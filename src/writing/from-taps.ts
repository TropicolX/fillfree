import { compared, flat, within } from '../ai/backed';
import { BankEntry } from '../bank/entry';
import type { Profile } from '../profiles/profile';
import { datedLines } from './from-resume';
import type { Told } from './write';

/*
 * An answer from what the person tapped on a question's own card (DESIGN 6, "Taps on a question's
 * own card"): what they tapped, what they typed under it, and the lines of their resume that name
 * what they tapped, as one entry, so an answer is written from it and held to it as one is to an
 * entry of the bank. It's kept nowhere: only the answer filled in is, as any card's is.
 */

/** The start of the ID of an entry made from taps, which no entry in the bank has. */
const TAPPED = 'tapped:';

/** Whether an entry is what they tapped on the question's own card, which answers it. */
export const isFromTaps = ({ id }: Pick<Told, 'id'>): boolean => id.startsWith(TAPPED);

/** Which of the taps a card offers the entry of a draft was made from, in the card's order. */
export const tappedIn = (
  from: Pick<Told, 'id'>,
  { onResume, others }: { onResume: readonly string[]; others: readonly string[] },
): string[] => {
  if (!isFromTaps(from)) return [];
  const tapped = `, ${from.id.slice(TAPPED.length)}, `;
  return [...onResume, ...others].filter((tap) => tapped.includes(`, ${tap}, `));
};

/** The most lines of the resume an answer takes: enough to say what a few were used for. */
const MOST_LINES = 3;

/** The most a label holds, as the bank's entries have it. */
const LABEL = 120;

/** What the request says of an answer from taps, whose taps are the answer itself. */
export const FROM_TAPS_WORDS =
  'What they tapped answers the question. Start with one sentence that names all of it, as they’d say it, and set none apart: never which they know best, use most or have really used. Then say only what their own words say: a line that names one is about that one alone, and a line that names none is about all of them. Never say how well, how often or how long unless their words do. End where their words end: nothing on what they do about something, learned from it or think of it that they didn’t say.';

/** Whether some words name a tap, or a line of the resume does, as a word of its own. */
const names = (words: string, tap: string) => within(compared(flat(words)), compared(flat(tap)));

/** Whether a sentence names all they tapped, so "the ones I know best" sets none apart. */
export const namesAll = (sentence: string, taps: readonly string[]): boolean =>
  taps.every((tap) => names(sentence, tap));

/** Words that set one thing above others: "the one I actually use", "I work most with". */
const APART =
  /\b(?:the (?:only |main )?ones? (?:that |which )?I|most|mostly|mainly|best|actually)\b/gi;

/** Whether a sentence sets one thing above others in words `theirs` don't have: they never did. */
export const setsApart = (sentence: string, theirs: string): boolean =>
  (sentence.match(APART) ?? []).some((words) => !names(theirs, words));

/** "I haven't said much about how I used it", "I don't have anything specific to share". */
const UNSAID =
  /\b(?:haven['’]t|have not|don['’]t|do not|nothing)\b[^.!?]*\b(?:said|told|mentioned|(?:to|can) (?:say|tell|share|add|point to))\b/i;

/** Whether a sentence tells the employer there's something they haven't said. */
export const leavesUnsaid = (sentence: string): boolean => UNSAID.test(sentence);

/**
 * The taps nothing is said of, neither in what they typed nor on their resume, which an answer can
 * only name. None where a line names no tap: it's what they typed under them all.
 */
export function onlyNamed({ taps, words }: Pick<Told, 'taps' | 'words'>): string[] {
  const lines = words.split('\n').filter((line) => line.trim() !== '');
  if (lines.some((line) => !taps.some((tap) => names(line, tap)))) return [];
  return taps.filter((tap) => !names(words, tap));
}

/** What the request says of an answer from these taps: the ones it can only name, by name. */
export function fromTapsWords(entry: Pick<Told, 'taps' | 'words'>): string {
  const named = onlyNamed(entry);
  if (named.length === 0) return FROM_TAPS_WORDS;
  return named.length === entry.taps.length
    ? `${FROM_TAPS_WORDS} They say nothing more of any of them, so that first sentence is the whole answer.`
    : `${FROM_TAPS_WORDS} They say nothing more of ${named.join(' or ')}: that belongs in the first sentence and nowhere else, not even to say there’s no more to tell.`;
}

/** The entry an answer is written from, of what they tapped and typed, and the lines naming it. */
export function fromTaps(
  tapped: readonly string[],
  words: string,
  profile: Profile | undefined,
): Told {
  // A line that names one itself: a job's title that does says nothing of the lines under it.
  const naming = (line: string) => tapped.some((tap) => names(line, tap));
  const lines = profile === undefined ? [] : datedLines(profile, naming).slice(0, MOST_LINES);
  return BankEntry.parse({
    id: `${TAPPED}${tapped.join(', ')}`,
    createdAt: 0,
    updatedAt: 0,
    profileId: profile?.id ?? null,
    shelf: 'how-i-work',
    label: tapped.join(', ').slice(0, LABEL).trimEnd(),
    words: [words.trim(), ...lines].filter((line) => line !== '').join('\n'),
    taps: [...tapped],
  }) as Told;
}
