import type { Step, Steps, Where } from '../../bank/entry';
import { STEPS } from '../../bank/steps';
import type { Profile } from '../../profiles/profile';
import { choicesFor, type StepChoices } from '../../questions/choices/choices';
import { workAt } from '../../questions/choices/line-of-work';
import type { Moment } from '../../questions/choices/suggested';
import { saysItEnded, toldBesides } from '../../questions/steps-told';
import { storyKindOf, type StoryKind } from '../../questions/themes';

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
  /** What their AI suggested for where it was, and whether that came with the card up. */
  theirs?: readonly Moment[];
  isLate?: boolean;
}) => Readonly<Record<StepName, StepChoices>>;

/** What can be tapped for a question, by someone with this profile. */
export const choicesAt =
  (question: string, profile: Pick<Profile, 'experience'> | undefined): ChoicesAt =>
  ({ where, ...told }) => {
    const { about: started, ...after } = choicesFor(question, {
      ...told,
      work: workAt(where, profile),
    });
    return { started, ...after };
  };

/** A story as far as it's told: each step they gave, and those they passed. */
export interface Telling {
  /** The kind of story the question asks for, as a mistake is told differently. */
  kind: StoryKind;
  given: Readonly<Partial<Record<StepName, Step>>>;
  passed: readonly StepName[];
}

/** The story a question asks for, with nothing of it told. */
export const nothingYet = (question: string): Telling => ({
  kind: storyKindOf(question),
  given: {},
  passed: [],
});

/** A card as they left it: the story so far, what's in the line at each step, and where it was. */
export interface Begun {
  telling: Telling;
  typed: Readonly<Partial<Record<StepName, string>>>;
  place: string | undefined;
  /** Whether it came up before what their AI suggested did. */
  isLate: boolean;
}

/**
 * The fewest words of their own that can tell more than the step they're at: "I told her we'd sort
 * it" is what they did, and the end of no story.
 */
const TELLS_IT = 12;

/** Whether a step is a telling of their own, which can say more than the step they're at. */
const isTelling = ({ words, by }: Step): boolean =>
  by === 'them' && words.split(/\s+/u).length >= TELLS_IT;

/**
 * What the words they said at a step tell besides, for the steps after it. A mistake is something
 * they did too, and their words for it say nothing plain of what they did about it, so it's asked.
 */
function toldBy(step: Step, at: StepName, kind: StoryKind): readonly StepName[] {
  if (!isTelling(step)) return [];
  if (at === 'started') return kind === 'mistake' ? [] : toldBesides(step.words);
  return saysItEnded(step.words) ? ['ended'] : [];
}

/**
 * Whether they've told enough in their own words for it to be the whole story, where nothing in
 * them plainly says so: one press says it is, in place of a "Skip" for each step left.
 */
export const mayBeWhole = ({ given }: Telling): boolean =>
  STEPS.some((step) => {
    const one = given[step];
    return one !== undefined && isTelling(one);
  });

/** The steps nothing was given for, as what they said at one before says them too. */
export const toldAlready = ({ kind, given }: Telling): readonly StepName[] =>
  STEPS.flatMap((step) => {
    const one = given[step];
    return one === undefined ? [] : toldBy(one, step, kind);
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
 * step's choices, as what goes with one moment may not go with another, and where they haven't now
 * said it in their own words. What they said stays.
 */
export function withStep(
  telling: Telling,
  at: StepName,
  step: Step,
  choices: (about: string) => Readonly<Record<StepName, StepChoices>>,
): Telling {
  const now = at === 'started' ? choices(step.words) : undefined;
  const told = toldBy(step, at, telling.kind);
  const stays = (each: StepName, { words, by }: Step): boolean => {
    if (by === 'them') return true;
    if (told.includes(each)) return false;
    return now === undefined || [...now[each].first, ...now[each].other].includes(words);
  };
  const given: Telling['given'] = Object.fromEntries(
    STEPS.flatMap((each) => {
      const one = each === at ? step : telling.given[each];
      return one !== undefined && (each === at || stays(each, one)) ? [[each, one]] : [];
    }),
  );
  return { ...telling, given, passed: telling.passed.filter((each) => each !== at) };
}

/** The story with a step that nothing's given for passed, and so not asked again. */
export const withoutStep = (telling: Telling, at: StepName): Telling => ({
  ...telling,
  passed: [...telling.passed.filter((each) => each !== at), at],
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
