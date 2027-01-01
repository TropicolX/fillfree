import type { Step, Steps, Where } from '../../bank/entry';
import { STEPS } from '../../bank/steps';
import type { Profile } from '../../profiles/profile';
import { choicesFor, type StepChoices } from '../../questions/choices/choices';
import { workAt } from '../../questions/choices/line-of-work';
import { piecesIn } from '../../questions/gaps';

/*
 * How a story is told in three taps (SPEC 4.14, "Taps first, and the answer straight after"): what
 * it was about, what they did and how it ended. This is what the card knows of where it is; what
 * it looks like is `ThreeTaps`.
 */

export type StepName = keyof Steps;

/** What each step asks. */
export const PROMPTS: Readonly<Record<StepName, string>> = {
  started: 'What was it about?',
  did: 'What did you do?',
  ended: 'How did it end?',
};

/** What can be tapped at each step, where it was and what it was about being known or not. */
export type ChoicesAt = (told: {
  where: Where | undefined;
  about: string | undefined;
}) => Readonly<Record<StepName, StepChoices>>;

/** What can be tapped for a question, by someone with this profile and what their AI suggested. */
export const choicesAt =
  (
    question: string,
    profile: Pick<Profile, 'experience'> | undefined,
    suggested: Parameters<typeof choicesFor>[1] = {},
  ): ChoicesAt =>
  ({ where, about }) => {
    const { about: started, ...after } = choicesFor(question, {
      ...suggested,
      work: workAt(where, profile),
      about,
    });
    return { started, ...after };
  };

/** A story as far as it's told: each step they gave, and those they passed. */
export interface Telling {
  given: Readonly<Partial<Record<StepName, Step>>>;
  passed: readonly StepName[];
}

export const NOTHING_YET: Telling = { given: {}, passed: [] };

/**
 * The fewest words of their own that can tell more than the step they're at: "I told her we'd sort
 * it" is what they did, and the end of no story.
 */
const TELLS_IT = 12;

/** The steps after this one that what they said at it tells too, by what a story's words have. */
function toldBy({ words, by }: Step, at: StepName): StepName[] {
  if (by === 'tap' || words.split(/\s+/u).length < TELLS_IT) return [];
  const has = piecesIn(words);
  return [
    ...(at === 'started' && has.has('part') ? (['did'] as const) : []),
    ...(at !== 'ended' && has.has('ending') ? (['ended'] as const) : []),
  ];
}

/** The steps nothing was given for, as what they said at one before says them too. */
export const toldAlready = ({ given }: Telling): readonly StepName[] =>
  STEPS.flatMap((step) => {
    const one = given[step];
    return one === undefined ? [] : toldBy(one, step);
  }).filter((step) => given[step] === undefined);

/** The step to ask next: the first that's neither given, nor passed, nor told already. */
export function nextStep(telling: Telling): StepName | undefined {
  const { given, passed } = telling;
  const told = toldAlready(telling);
  return STEPS.find(
    (step) => given[step] === undefined && !passed.includes(step) && !told.includes(step),
  );
}

/**
 * The story with a step given, or given again. A tap after it stays where it's still among that
 * step's choices: what goes with one moment may not go with another. What they said stays.
 */
export function withStep(
  telling: Telling,
  at: StepName,
  step: Step,
  choices: (about: string) => Readonly<Record<StepName, StepChoices>>,
): Telling {
  const given = { ...telling.given, [at]: step };
  const passed = telling.passed.filter((each) => each !== at);
  if (at !== 'started') return { given, passed };
  const now = choices(step.words);
  const stays = (after: 'did' | 'ended'): Partial<Record<StepName, Step>> => {
    const one = given[after];
    if (one === undefined) return {};
    const { first, other } = now[after];
    return one.by === 'them' || [...first, ...other].includes(one.words) ? { [after]: one } : {};
  };
  return { given: { started: step, ...stays('did'), ...stays('ended') }, passed };
}

/** The story with a step passed: nothing is given for it, and it isn't asked again. */
export const withoutStep = ({ given, passed }: Telling, at: StepName): Telling => ({
  given: { ...given, [at]: undefined },
  passed: [...passed.filter((each) => each !== at), at],
});

/**
 * The story to keep and write from: two of its steps, or anything in their own words. One tap
 * alone is no story.
 */
export function storyFrom({ given }: Telling): Steps | undefined {
  const { started = null, did = null, ended = null } = given;
  const steps = [started, did, ended].filter((step) => step !== null);
  return steps.length > 1 || steps.some(({ by }) => by === 'them')
    ? { started, did, ended }
    : undefined;
}
