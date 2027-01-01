import { z } from 'zod';
import { buildMessages, type PageText } from '../../ai/prompt';
import type { Task } from '../../ai/run-task';
import { logger } from '../../lib/logger';
import { habitsIn } from '../../writing/habits';
import { curled } from '../../writing/made-up-words';
import { storyKindOf } from '../themes';
import { AFTER, type Four } from './by-theme';

/*
 * What someone can tap to tell a story, as their AI suggests it from their resume and the job
 * (SPEC 4.14, "The choices fit the person's work, this job and the question"). One request brings
 * all three steps: four moments, each with what they may have done and how it may have ended. None
 * of it happened until it's tapped, and code holds every line before anybody sees it. A moment it
 * refuses isn't offered, and a later step's line gives way to fillfree's own at that place, so
 * every step still has its four.
 */

/** One way the story could go: what it was about, then what they can tap after it. */
export interface Moment {
  about: string;
  did: Four;
  ended: Four;
}

/** What the choices are suggested from: all of it already fit to send. */
export interface SuggestFrom {
  /** The question as the form asks it. */
  question: string;
  /** Their resume, in words. */
  resume: string;
  /** Where the story is from, as the card says it ("Fleet planner at Kelpline Ports"). */
  where?: string | undefined;
  job?: { title: string; company: string; posting: string } | undefined;
}

export const ModelMoments = z.object({
  moments: z.array(
    z.object({
      moment: z.string().describe('how it started, and no more'),
      did: z.array(z.string()).describe('four things they may have done'),
      ended: z.array(z.string()).describe('four ways it may have ended, from good to not so good'),
    }),
  ),
});
export type ModelMoments = z.infer<typeof ModelMoments>;

export const SUGGEST_SYSTEM = [
  'A person is answering a question on a job application by tapping, not typing. You suggest what they can tap. Nothing you suggest is true until they tap it, so suggest ordinary things that happen to most people in their line of work. The right person should read one and think “oh yes, that”.',
  'Give four moments. Each is an everyday one that nearly everybody in that job has had, in words you can picture. For somebody who cuts hair: “A client wanted a colour I didn’t think would suit them”, “Two people turned up for the same appointment”. Ask of each whether nine in ten people with this resume would say “yes, that happened to me”. Where they wouldn’t, take out what makes it rare: the exact object, the tool, the time of year, a system being replaced, somebody leaving or getting hurt. “A bride wanted her hair redone an hour before the wedding” is one person’s story, and hardly anybody would tap it. Never use these examples. Only something their resume says they made or looked after can be named, and where the question asks for something they made or are proud of, that comes first: each is a thing they made and who it was for. Each says who else was in it by their role, and how it started: not what they did, nor how it ended. Make the four different in what they are about, and put first the ones most people would say yes to.',
  'For each moment give four things they may have done, each with the small real detail that makes it believable: why they went that way, or what they found when they looked. Each is one plain action they would remember doing: what they said, asked, checked, made or moved, and how. “I stopped replying to comments and called them”, never “I communicated clearly”. Make the four really different. One of them is modest: they asked someone else, waited, or went along with it.',
  'For each moment give four ways it ended, from good to not so good. Each says what was different afterwards, in plain words, with the small real detail: what the trouble turned out to be, which part was done and which was left. One is mixed, such as the other person being partly right or only part of it being sorted. One is that it did not really work out. Each must make sense whichever of the four things they did, so never refer to one of them. No feelings and no lessons.',
  'Each fits on a small button: one short sentence, 8 to 14 words, never more. Say one thing in it and stop. Where you’d add a second half after “and”, “but”, “so” or “because”, keep whichever half says more. First person, everyday words, contractions, and a small everyday word first, not a grand one. No numbers, no names of people or companies, no dates, no dashes or brackets, no job-advert words (stakeholder, solution, proactive, ensure, implement). Nothing so serious that nobody would tell an employer. Only use tools, places and people their resume or their line of work makes likely, and never say they had a duty their resume does not suggest.',
].join('\n\n');

/** The most characters sent of the posting, and of a title or a company's name. */
const MOST_POSTING = 3_000;
const MOST_NAME = 300;

const page = (source: string, text: string): PageText[] =>
  text.trim() === '' ? [] : [{ source, text: text.trim() }];

/** The one request for a story's choices, sent as the form is read. */
export function suggestTask({ question, resume, where, job }: SuggestFrom): Task<ModelMoments> {
  const pages = [
    ...page('their resume', resume),
    ...page(
      'the job they’re applying for',
      [job?.title ?? '', job?.company ?? '']
        .map((one) => one.trim().slice(0, MOST_NAME))
        .filter((one) => one !== '')
        .join(', at '),
    ),
    ...page('what its posting says', job?.posting.slice(0, MOST_POSTING) ?? ''),
    ...page('where all four moments happened', where?.slice(0, MOST_NAME) ?? ''),
    ...page('the question on the form', question),
  ];
  const size = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    // Shown in Usage as "Suggest what to tap".
    name: 'suggest what to tap',
    needs: { strong: true, structured: true, inputTokens: 900 + Math.ceil(size / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SUGGEST_SYSTEM,
          task: 'Suggest what they can tap to answer the question on the form.',
          pages,
        }),
        name: 'story_choices',
        schema: ModelMoments,
        // Nobody waits for it, and a free AI that thinks it over comes too late to be shown.
        thinking: 'off',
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

/** The most characters of a choice: four lines of a pill in the narrowest panel. */
const LONGEST = 100;
/** A choice of one or two words says nothing that happened. */
const FEWEST_WORDS = 4;
/** The most moments the card has room for. */
const MOST_MOMENTS = 4;
/** The words with a capital that name nobody: days, "I", and the initials anybody at work says. */
const NAMES_NOBODY =
  /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|I(?:’\p{L}+)?|APIs?|CVs?|GP|HR|IT|PDFs?|PR|TV|VAT)$/u;

/** A text's words, with no mark at a word's end but "C++" and "C#"'s own. */
const wordsIn = (text: string) =>
  text.match(/[\p{L}\p{N}](?:[\p{L}\p{N}’+#./-]*[\p{L}\p{N}+#])?/gu) ?? [];

/** What a word names: each part of a joined one, without its "’s": "Ropebook/Excel", "Excel-based". */
const partsOf = (word: string) => word.split(/[/-]/u).map((part) => part.replace(/’s$/u, ''));

/** What a resume names, with every other word of it. */
const namedIn = (resume: string): ReadonlySet<string> =>
  new Set(wordsIn(curled(resume)).flatMap(partsOf));

/** Whether a line's word names nothing but what the resume does. */
const isKnown = (word: string, known: ReadonlySet<string>) =>
  partsOf(word).every(
    (part) => !/^\p{Lu}/u.test(part) || NAMES_NOBODY.test(part) || known.has(part),
  );

/**
 * A line as a pill shows it: no full stop or quotes round all of it, and a capital first. What
 * somebody said in it keeps both its quotes.
 */
function asShown(line: string): string {
  const plain = curled(line)
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[.!]+(?=[”"]?$)/u, '')
    .replace(/^[“"]([^“”"]*)[”"]$/u, '$1')
    .trim();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/**
 * Whether a line can be shown: short, one plain sentence with no figure, no name their resume
 * doesn't have, and nothing of a machine's way of putting it, its dashes and colons among them.
 */
function canShow(line: string, known: ReadonlySet<string>): boolean {
  const words = wordsIn(line);
  return (
    line.length <= LONGEST &&
    words.length >= FEWEST_WORDS &&
    !/[\p{N}()[\]{}<>/]|[.!?] |\?$/u.test(line) &&
    words.slice(1).every((word) => isKnown(word, known)) &&
    habitsIn(`${line}.`).length === 0
  );
}

/** The moments the card can offer from what their AI suggested, each with its two steps of four. */
export function momentsHeld(
  { moments }: ModelMoments,
  { question, resume }: Pick<SuggestFrom, 'question' | 'resume'>,
): readonly Moment[] {
  const own = AFTER[storyKindOf(question)];
  const known = namedIn(resume);
  const seen = new Set<string>();
  const held = (line: string | undefined): string | undefined => {
    const shown = asShown(line ?? '');
    if (!canShow(shown, known) || seen.has(shown)) return undefined;
    seen.add(shown);
    return shown;
  };
  const four = (lines: readonly string[], ours: Four): Four => [
    held(lines[0]) ?? ours[0],
    held(lines[1]) ?? ours[1],
    held(lines[2]) ?? ours[2],
    held(lines[3]) ?? ours[3],
  ];
  return moments.slice(0, MOST_MOMENTS).flatMap(({ moment, did, ended }) => {
    const about = held(moment);
    return about === undefined
      ? []
      : [{ about, did: four(did, own.did), ended: four(ended, own.ended) }];
  });
}

/**
 * What a story's card can offer from the person's AI (`ask` runs the request), held in code. None
 * where it fails: fillfree's own are there without it.
 */
export async function momentsFor(
  from: SuggestFrom,
  ask: (task: Task<ModelMoments>) => Promise<ModelMoments>,
): Promise<readonly Moment[]> {
  const suggested = await ask(suggestTask(from)).catch((error: unknown) => {
    logger.warn('Panel: their AI couldn’t suggest what to tap', error);
    return undefined;
  });
  return suggested === undefined ? [] : momentsHeld(suggested, from);
}
