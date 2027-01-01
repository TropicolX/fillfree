import type { AskStep } from '../../questions/prepare/prepare';
import type { TappedStep } from '../../writing/tapped/tapped';

/*
 * What somebody has given on the card that asks a written question in taps (SPEC 4.14; DESIGN 6,
 * "Two steps for a written question"). What it looks like is `TapSteps`.
 */

/** What they gave at a step: the choices tapped, by name, and what's in its line. */
export interface Given {
  tapped: readonly string[];
  typed: string;
}

/** A card as they left it: what's given at each step, and the one they were at. */
export interface BegunSteps {
  given: readonly Given[];
  at: number;
}

export const NOTHING_GIVEN: Given = { tapped: [], typed: '' };

/** All they typed or said on a card themselves, as one. */
export const typedIn = (begun: BegunSteps | undefined): string =>
  (begun?.given ?? [])
    .map(({ typed }) => typed.trim())
    .filter((words) => words !== '')
    .join(' ');

export const isGiven = ({ tapped, typed }: Given): boolean =>
  tapped.length > 0 || typed.trim() !== '';

/** The steps with one given, or given again. */
export const withGiven = (given: readonly Given[], at: number, now: Given): Given[] =>
  Array.from({ length: Math.max(given.length, at + 1) }, (_, each) =>
    each === at ? now : (given[each] ?? NOTHING_GIVEN),
  );

/** A step's choices with one tapped or untapped, where it takes several, or tapped alone. */
export const tapOn = (step: AskStep, { tapped, typed }: Given, name: string): Given => ({
  typed,
  tapped: !step.many
    ? [name]
    : tapped.includes(name)
      ? tapped.filter((each) => each !== name)
      : [...tapped, name],
});

/** What they gave at a step, on one line: none where they passed it. */
export function saidAt(given: Given | undefined): string | undefined {
  if (given === undefined || !isGiven(given)) return undefined;
  return [...given.tapped, given.typed.trim()].filter((words) => words !== '').join(', ');
}

/**
 * What the answer is written from: each step with what they gave it, in its choices' order. None
 * where they gave nothing at all. What they typed where a step hadn't come yet is said of the
 * question itself.
 */
export function givenSteps(
  question: string,
  steps: readonly AskStep[],
  given: readonly Given[],
): TappedStep[] | undefined {
  if (!given.some(isGiven)) return undefined;
  const asked = [
    ...steps,
    ...given.slice(steps.length).map(() => ({ prompt: question, choices: [] })),
  ];
  return asked.flatMap(({ prompt, choices }, at) => {
    const now = given[at] ?? NOTHING_GIVEN;
    if (at >= steps.length && !isGiven(now)) return [];
    const typed = now.typed.trim();
    return {
      prompt,
      tapped: choices.filter(({ name }) => now.tapped.includes(name)),
      ...(typed === '' ? {} : { typed }),
    };
  });
}
