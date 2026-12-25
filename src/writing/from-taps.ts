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
  'What they tapped answers the question: name each one, in sentences, as they’d say it. Say what one was for, where, or how it went only where their own words say so. Where they say nothing of one, naming it is enough: never come back to it with a sentence that says only that they know it or used it too. Never say how well, how often or how long unless their words do. End where their words end: nothing on what they do about something, learned from it or think of it that they didn’t say.';

/** The entry an answer is written from, of what they tapped and typed, and the lines naming it. */
export function fromTaps(
  tapped: readonly string[],
  words: string,
  profile: Profile | undefined,
): Told {
  const names = tapped.map((tap) => compared(flat(tap)));
  // A line that names one itself: a job's title that does says nothing of the lines under it.
  const naming = (line: string) => names.some((name) => within(compared(flat(line)), name));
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
