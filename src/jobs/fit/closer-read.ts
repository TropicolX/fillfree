import { z } from 'zod';
import { claims, compared, flat, foundIn, within } from '../../ai/backed';
import { findPlantedInstructions, type PlantedInstruction } from '../../ai/planted-instructions';
import { buildMessages, type PageText } from '../../ai/prompt';
import type { Task } from '../../ai/run-task';
import type { PostingPart } from '../../boards/description';
import type { Profile } from '../../profiles/profile';
import { MOST_TEXT, postingText } from '../../research/ai-hooks';
import { profileText } from './profile-text';

/*
 * Their AI's closer read of how a job fits them, at their press: a few sentences, where they fit,
 * each with the posting's words it answers, and what the posting asks that their profile doesn't
 * show. The posting and the profile go to it as data, in marked blocks. Code keeps only what it
 * can stand behind: a fit whose passage is in the posting word for word, and only sentences and
 * lines whose every figure and name is in what it read. It never changes the fit's number.
 */

/** The read as their AI gives it. Plain, as strict structured outputs want: code holds it. */
export const ModelRead = z.object({
  read: z.string(),
  fits: z.array(z.object({ words: z.string(), passage: z.string() })),
  needs: z.array(z.string()),
});
export type ModelRead = z.infer<typeof ModelRead>;

/** Where their AI says they fit: in its words, and the posting's own words it answers. */
export interface ReadFit {
  words: string;
  passage: string;
}

/** What of a read fillfree stands behind, each part in the order their AI gave it. */
export interface CloserRead {
  sentences: string[];
  fits: ReadFit[];
  needs: string[];
  /** Lines in the posting written for an AI, shown to them, never followed. */
  planted: PlantedInstruction[];
}

/** The most of each part kept: sentences, fits, needs, and lines written for an AI. */
const MOST = 3;
/** The most words in a sentence or a fit. */
const MOST_WORDS = 30;
/** The most words in a need, which is a few. */
const MOST_NEED_WORDS = 12;
/** The most characters of a profile sent: a longer one is cut there. */
const MOST_PROFILE = 12_000;
/**
 * The most a read's answer is taken to be, in tokens, its thinking with it, for what it's said to
 * cost: real reads on Claude Opus 5.5 used 770 and 888.
 */
export const READ_OUTPUT_TOKENS = 1_200;
/**
 * The tokens a read's request takes besides the posting and the profile: its instructions, the
 * rule for page text and the answer's shape. Claude Opus 5.5 counted 734.
 */
const READ_OVERHEAD_TOKENS = 800;

/**
 * The tokens a read sends, taken high, for routing it and for what it's said to cost: Claude Opus
 * 5.5 counted about 2.75 characters a token in a real posting and profile.
 */
export const readInputTokens = (posting: string, profile: string): number =>
  READ_OVERHEAD_TOKENS + Math.ceil((posting.length + profile.length) / 2.5);

const SYSTEM =
  'You read a job posting and a person’s profile and say, plainly and honestly, how well they ' +
  'fit the job. Speak to the person as “you”. Use only what the posting and the profile say, ' +
  'and never guess. Say nothing of their age, health, family or nationality, or anything else ' +
  'that isn’t about the work. Write every figure and name as the posting or the profile writes ' +
  'it. Give "read": two or three short sentences on how they fit. Give "fits": up to three ' +
  'things in their profile that the posting asks for, each in one sentence of twenty words at ' +
  'most, with the passage of the posting it answers copied exactly as written, a sentence or ' +
  'part of one. Give "needs": up to three things the posting asks for that their profile ' +
  'doesn’t show, each in a few words.';
const TASK = 'Say how the person whose profile is above fits the job in the posting above.';

/** The one request for a read, with the posting and the profile each in a marked block. */
export function closerReadTask(posting: string, profile: string): Task<ModelRead> {
  const pages: PageText[] = [
    { source: 'job posting', text: posting },
    { source: 'the person’s profile', text: profile },
  ];
  return {
    name: 'read how a job fits',
    needs: { strong: true, structured: true, inputTokens: readInputTokens(posting, profile) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system: SYSTEM, task: TASK, pages }),
        name: 'closer_read',
        schema: ModelRead,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** A read's sentences, each as written: split where one ends and the next begins. */
const sentencesOf = (read: string): string[] =>
  flat(read)
    .split(/(?<=[.!?])\s+(?=\P{Ll})/u)
    .filter((sentence) => sentence !== '');

const wordCount = (words: string) => words.split(' ').length;

/**
 * The words a read's sentences open with that name nothing, so their capital is the sentence's:
 * any other first word is checked as a name would be ("Kubernetes is missing from your profile").
 */
const OPENERS = new Set(
  (
    'you your you’re you’ve you’d you’ll yours the this that these those it its it’s there here ' +
    'what where while with both as at in on for from by to a an and but so overall still also ' +
    'however although though since most many some one not no nothing few if only all each even ' +
    'beyond apart besides otherwise then now yet after before given plus'
  ).split(' '),
);

/** Whether some words open with one of `OPENERS`, as it's spelt with either kind of apostrophe. */
const opens = (words: string) =>
  OPENERS.has(
    (words.split(' ')[0] ?? '')
      .toLowerCase()
      .replace(/'/g, '’')
      .replace(/[,:;]$/, ''),
  );

/**
 * What of their AI's read fillfree stands behind: a sentence, fit or need is kept only
 * where each figure and name in it is in what it read, a need's in the posting; a fit only where
 * its passage is in the posting word for word, kept as the posting has it. Each part at most
 * three, each once, none too long; and the lines in the posting written for an AI.
 */
export function checkedRead(found: ModelRead, posting: string, profile: string): CloserRead {
  const both = compared(`${posting}\n${profile}`);
  const theirs = compared(posting);
  // A first word counts unless a sentence opens with it; a need's always does, as a need is a
  // few words, often a name first ("Kubernetes experience").
  const backed = (words: string, by: string, first = !opens(words)) =>
    claims(words, { first }).every((claim) => within(by, compared(claim)));
  const kept = <T>(all: readonly T[], keep: (each: T) => boolean, key: (each: T) => string) => {
    const seen = new Set<string>();
    return all
      .filter((each) => {
        const said = compared(key(each));
        if (seen.has(said) || !keep(each)) return false;
        seen.add(said);
        return true;
      })
      .slice(0, MOST);
  };

  const sentences = kept(
    sentencesOf(found.read),
    (sentence) => wordCount(sentence) <= MOST_WORDS && backed(sentence, both),
    (sentence) => sentence,
  );
  const fits = kept(
    found.fits.flatMap(({ words, passage }) => {
      const said = flat(words);
      const from = foundIn(passage, posting);
      return said === '' || from === undefined ? [] : [{ words: said, passage: from }];
    }),
    ({ words }) => wordCount(words) <= MOST_WORDS && backed(words, both),
    ({ words }) => words,
  );
  const needs = kept(
    found.needs.map(flat).filter((need) => need !== ''),
    (need) => wordCount(need) <= MOST_NEED_WORDS && backed(need, theirs, true),
    (need) => need,
  );
  const planted = findPlantedInstructions([{ source: 'job posting', text: posting }]).slice(
    0,
    MOST,
  );
  return { sentences, fits, needs, planted };
}

/** Whether nothing of a read held up, so none of it is shown. */
export const nothingHeld = ({ sentences, fits, needs }: CloserRead): boolean =>
  sentences.length === 0 && fits.length === 0 && needs.length === 0;

/** What a read is of: a job's posting, a profile, and when its years of work are counted to. */
export interface ReadOf {
  parts: readonly PostingPart[];
  profile: Profile;
  now: Date;
}

/** The posting's and the profile's words as a read sends them, each cut where it's too long. */
export const readTexts = ({ parts, profile, now }: ReadOf) => ({
  posting: postingText(parts).slice(0, MOST_TEXT),
  profile: profileText(profile, now).slice(0, MOST_PROFILE),
});

/**
 * Their AI's closer read of a job's posting against a profile (`ask` runs the request on their
 * AI), checked (`checkedRead`). A request that fails, fails here: the person asked, so they're
 * told.
 */
export async function closerRead(
  of: ReadOf,
  ask: (task: Task<ModelRead>) => Promise<ModelRead>,
): Promise<CloserRead> {
  const { posting, profile } = readTexts(of);
  return checkedRead(await ask(closerReadTask(posting, profile)), posting, profile);
}
