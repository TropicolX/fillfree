import { compared, flat, within } from '../ai/backed';
import { ProviderError } from '../ai/errors';
import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import { asksOf, type Term } from '../jobs/fit/asks';
import type { Profile } from '../profiles/profile';
import type { Item } from '../tailoring/changes';
import { MOST_PLANTED } from '../tailoring/tailor';
import type { Flag } from '../tailoring/traced';
import { type Place, truthAt, truthOfThem } from '../tailoring/truth';
import type { Ask } from '../writing/rewrite';
import { flagsIn, type Held } from './held';
import {
  againRequest,
  type From,
  letterRequest,
  type LetterOf,
  type ModelLetter,
  type Sent,
} from './request';
import { withoutTellTales } from './tell-tales';

/*
 * A cover letter's paragraphs (SPEC 4.6): written by their AI in one request (`letterRequest`),
 * each kept with what it's from and what in it isn't true there (`flagsIn`). A paragraph is
 * always shown, flagged or not, as the check can be wrong where one thing is said two ways.
 */

/** A paragraph of a letter, its words as one block, with what it's from and its flags. */
export interface Paragraph {
  words: string;
  from: From;
  flags: Flag[];
}

/** A letter's paragraphs, and any lines of the posting written for an AI. */
export interface Letter {
  paragraphs: Paragraph[];
  planted: PlantedInstruction[];
}

/** What a paragraph's `from` names, among what was sent. */
function fromOf(said: string, sent: Sent): From {
  const tag = said.replace(/^\[|\]$/g, '').trim();
  const lowered = tag.toLowerCase();
  if (lowered === 'opening' || lowered === 'closing') return { part: lowered };
  const tagged = sent.tags.get(tag.toUpperCase());
  if (tagged === undefined) return { part: 'profile' };
  return tagged.part === 'story'
    ? { part: 'story', entry: tagged.entry.id, under: tagged.under }
    : tagged;
}

/** The profile's jobs and projects a sentence names, by employer or by name. */
const namedIn = (sentence: string, { experience, projects }: Profile): Place[] => {
  const says = (name: string) => name.trim() !== '' && within(compared(sentence), compared(name));
  return [
    ...experience
      .filter(({ company }) => says(company))
      .map(({ id }): Place => ({ part: 'job', id })),
    ...projects.filter(({ name }) => says(name)).map(({ id }): Place => ({ part: 'project', id })),
  ];
};

/** Where a paragraph from one job, project or story sits: none for the others. */
function sourceOf(from: From): Item | undefined {
  switch (from.part) {
    case 'story':
      return from.under;
    case 'job':
    case 'project':
      return from;
    case 'opening':
    case 'closing':
    case 'profile':
      return undefined;
  }
}

/**
 * What a paragraph is held to. A sentence in which they speak of themselves: in the opening, the
 * closing or a paragraph that names nothing sent, to all that's known; in one from a job, a
 * project or a story, to what's true there and at each of their jobs and projects it names, with
 * what's true of them anywhere (`truthOfThem`), so a figure or a claim from one job isn't moved to
 * another. Either way the job they're writing to is theirs to name: "the planner role in Leeds".
 */
export function heldFor(from: From, of: LetterOf, posting: string, terms: readonly Term[]): Held {
  const job = [of.job.title, of.job.company, of.job.place];
  const all = truthAt({ part: 'summary' }, of);
  const around = { said: [posting, ...job, ...all.said], unconfirmed: all.unconfirmed };
  const source = sourceOf(from);
  if (source === undefined) {
    const ofAll = { said: [...all.said, ...job], unconfirmed: all.unconfirmed };
    return { ofThem: () => ofAll, around, terms };
  }
  const wide = [...truthOfThem(of), ...job];
  return {
    ofThem: (sentence) => {
      const truths = [source, ...namedIn(sentence, of.profile)].map((place) => truthAt(place, of));
      return {
        said: [...wide, ...truths.flatMap(({ said }) => said)],
        unconfirmed: truths.flatMap(({ unconfirmed }) => unconfirmed),
      };
    },
    around,
    terms,
  };
}

/** A paragraph with words before it's checked: as one block, with what it's from. */
export type Kept = Omit<Paragraph, 'flags'>;

/**
 * What of their AI's letter fillfree keeps: each paragraph with words, as one block, in order,
 * with what it's from. A paragraph that names nothing sent is from the profile as a whole; none
 * is cut, nor the letter, which says its length where it's shown.
 */
export function paragraphsOf(found: ModelLetter, sent: Sent): Kept[] {
  return found.paragraphs.flatMap(({ from, words }) => {
    const kept = flat(words);
    return kept === '' ? [] : [{ words: kept, from: fromOf(from, sent) }];
  });
}

/**
 * The terms the posting asks for or calls a bonus. Its other words, such as who its customers are
 * or what the work covers, are no skill a sentence claims by saying them. A posting that heads
 * none of its parts as what it asks for has every term counted, as its fit does.
 */
export const askedIn = ({ job, parts }: LetterOf): readonly Term[] => {
  const terms = asksOf(job, parts)?.terms ?? [];
  return terms.some(({ asked }) => asked) ? terms.filter(({ asked }) => asked) : terms;
};

/** A paragraph with what in it isn't true where it's from (`heldFor`). */
export const checked = (
  { words, from }: Kept,
  of: LetterOf,
  posting: string,
  terms: readonly Term[],
): Paragraph => ({ words, from, flags: flagsIn(words, heldFor(from, of, posting, terms)) });

/**
 * A letter written by their AI (`ask`, run where they chose to), its tell-tales rewritten in a
 * light request (`withoutTellTales`) and each paragraph then checked (`checked`). Undefined where
 * there's nothing of theirs to write from, and nothing is asked. A request to write it that
 * fails, or gives no paragraph with words, fails here: they asked, so they're told.
 */
export async function writeLetter(of: LetterOf, ask: Ask): Promise<Letter | undefined> {
  const request = letterRequest(of);
  if (request === undefined) return undefined;
  const { posting } = request.sent;
  const terms = askedIn(of);
  const kept = paragraphsOf(await ask(request.task), request.sent);
  if (kept.length === 0) throw new ProviderError('invalid-output', 'The letter came back empty.');
  const drafted = kept.map(({ words, from }) => {
    const at = sourceOf(from);
    return { words, ...(at === undefined ? {} : { at }) };
  });
  const words = await withoutTellTales(drafted, of.profile, request.sent, ask);
  const paragraphs = kept.map((paragraph, at) =>
    checked({ ...paragraph, words: words[at] ?? paragraph.words }, of, posting, terms),
  );
  const planted = findPlantedInstructions([{ source: 'job posting', text: posting }]).slice(
    0,
    MOST_PLANTED,
  );
  return { paragraphs, planted };
}

/**
 * One paragraph of a letter (`at`) written again by their AI, from what it was from, with the
 * letter as it is now: its tell-tales rewritten on their own, as the rest of the letter may be
 * their words, and then checked. Undefined where there's nothing to write from. A request that
 * fails, or gives no words, fails here: they asked, so they're told.
 */
export async function writeAgain(
  of: LetterOf,
  letter: readonly Kept[],
  at: number,
  ask: Ask,
): Promise<Paragraph | undefined> {
  const was = letter[at];
  const request =
    was === undefined
      ? undefined
      : againRequest(
          of,
          letter.map(({ words }) => words),
          at,
          was.from,
        );
  if (request === undefined) return undefined;
  const words = flat((await ask(request.task)).words);
  if (words === '') throw new ProviderError('invalid-output', 'The paragraph came back empty.');
  const source = sourceOf(request.from);
  const [kept = words] = await withoutTellTales(
    [{ words, ...(source === undefined ? {} : { at: source }) }],
    of.profile,
    request.sent,
    ask,
  );
  const terms = askedIn(of);
  return checked({ words: kept, from: request.from }, of, request.sent.posting, terms);
}
