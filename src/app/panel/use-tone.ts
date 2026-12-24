import { useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import type { Checked, Refusal } from '../../writing/checked';

/*
 * A delicate question's card saying their answer again in a tone (SPEC 2.4; DESIGN 6, "A tone for
 * a delicate question"): their words kept as they wrote them, the request on its way, and what
 * came back. Nothing goes into the form from here: only "Fill it in" puts the box's words in.
 */

/** Where the tone is on a card. */
export type Toning =
  | { is: 'none' }
  | { is: 'writing'; theirs: string }
  | { is: 'written'; theirs: string }
  | { is: 'kept'; why: 'said more' | 'not taken' | 'no answer' };

/** The card's line over the box at each step, said as it changes. */
export const TONE_LINES = {
  writing: 'Making it brief and positive…',
  written:
    'Your AI made it brief and positive from what you wrote. Check it says only what’s true.',
  'said more': 'Your AI’s version said more than you did, so your words are as you wrote them.',
  'not taken': 'fillfree couldn’t use your AI’s version, so your words are as you wrote them.',
  'no answer': ERRORS.toneUnanswered.words,
} as const;

/** What code refuses in a tone's version for saying more than they did. */
const SAID_MORE: readonly Refusal[] = [
  'longer than theirs',
  'a name they never gave',
  'a figure they never gave',
  'a claim stronger than theirs',
];

/** Why their words stay, from what came back: nothing, more than they said, or else unusable. */
const keptFor = (checked: Checked | undefined): 'said more' | 'not taken' | 'no answer' =>
  checked === undefined
    ? 'no answer'
    : !checked.ok && SAID_MORE.includes(checked.why)
      ? 'said more'
      : 'not taken';

/** The box's error line where the link is pressed with nothing in it. */
export const WRITE_FIRST = 'Write what’s true first, in your own words.';

const lineOf = (toning: Toning): string | undefined =>
  toning.is === 'none'
    ? undefined
    : toning.is === 'kept'
      ? TONE_LINES[toning.why]
      : TONE_LINES[toning.is];

/**
 * The tone on a card that offers one (`onTone`), from the words in its box: its step, its line,
 * and what the link does. Nothing where the card offers none. A request still on its way is let
 * go as the card goes.
 */
export function useTone(
  onTone: ((words: string, signal: AbortSignal) => Promise<Checked | undefined>) | undefined,
  {
    words,
    put,
    empty,
  }: {
    words: string;
    /** Puts words in the box: their AI's, just written, or theirs, put back. */
    put: (words: string, byAi: boolean) => void;
    empty: () => void;
  },
) {
  const [toning, setToning] = useState<Toning>({ is: 'none' });
  const asking = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      asking.current?.abort();
    },
    [],
  );
  if (onTone === undefined) return undefined;

  const make = () => {
    const theirs = words;
    if (theirs.trim() === '') {
      // What became of words they've since cleared is said no more.
      setToning({ is: 'none' });
      empty();
      return;
    }
    const controller = new AbortController();
    asking.current = controller;
    setToning({ is: 'writing', theirs });
    void onTone(theirs, controller.signal).then((checked) => {
      if (controller.signal.aborted) return;
      if (checked?.ok === true) {
        put(checked.words, true);
        setToning({ is: 'written', theirs });
      } else {
        setToning({ is: 'kept', why: keptFor(checked) });
      }
    });
  };
  // "Back to my words": what they wrote, as they wrote it.
  const back = () => {
    if (toning.is !== 'written') return;
    put(toning.theirs, false);
    setToning({ is: 'none' });
  };
  // Their AI not answering is an error, with its code under the line; the other ways their words
  // stay are the check at work.
  const error =
    toning.is === 'kept' && toning.why === 'no answer' ? ERRORS.toneUnanswered : undefined;
  return { toning, line: lineOf(toning), error, make, back };
}
