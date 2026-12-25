import { standingKey, type Standing, type StandingTopic } from '../../bank/standing';

/*
 * What onboarding's "answer once" asks, and what of it is still to answer: the step's list beside
 * its card, and Settings' count of what's not answered yet.
 */

/**
 * The questions the step asks after where the person can already work, in order: everywhere else
 * first, which only means something after that list.
 */
export const QUESTIONS: readonly { topic: StandingTopic; leaveOut?: string }[] = [
  { topic: 'elsewhere' },
  { topic: 'moving' },
  { topic: 'start' },
  { topic: 'salary' },
  { topic: 'gender' },
  { topic: 'ethnicity' },
  { topic: 'disability' },
  { topic: 'veteran' },
  { topic: 'orientation' },
  { topic: 'transgender' },
  { topic: 'religion' },
  { topic: 'pronouns' },
];

/**
 * The self-ID questions most forms ask, which "prefer not to say to all of these" on any of them
 * answers, those not yet answered or left for a form.
 */
export const SELF_ID: readonly StandingTopic[] = ['gender', 'ethnicity', 'disability', 'veteran'];

/**
 * Why each of SELF_ID is asked, on its card over "prefer not to say to all of these": forms ask it,
 * and it's never an AI's (DESIGN 6, Self-ID on "answer once"). Only where a form asks is the
 * step's foot.
 */
export const SELF_ID_WHY =
  'Job forms ask this as a voluntary question. fillfree never shows it to an AI.';

/**
 * The self-ID questions fewer forms ask, the same way. Until one is answered or left on its own
 * they stand as one card, "More about you", and its "Answer them now" brings theirs.
 */
export const MORE: readonly StandingTopic[] = [
  'orientation',
  'transgender',
  'religion',
  'pronouns',
];

/** What the person has said on the step: where they can already work is null until they say. */
export interface Said {
  saved: readonly Standing[];
  /** The questions left for a form to ask, by their keys. */
  later: readonly string[];
  workIn: readonly string[] | null;
}

/** What's still to answer: where they can work, a question, or the questions of MORE as one. */
export type StillOpen = 'work' | 'more' | StandingTopic;

/**
 * Whether the questions of MORE stand as one, "More about you": until its "Answer them now" on this
 * visit (`opened`), or until one of them is answered or left on its own, as only its cards can.
 * Left together, by its "Ask me when it comes up", they're still one.
 */
export function moreAsOne({ saved, later }: Pick<Said, 'saved' | 'later'>, opened = false) {
  const left = MORE.filter((topic) => later.includes(topic)).length;
  return (
    !opened &&
    MORE.every((topic) => !saved.some((each) => standingKey(each) === topic)) &&
    (left === 0 || left === MORE.length)
  );
}

/**
 * What's still to answer, in the step's order: where they can work until they say or leave it,
 * then each question neither answered nor left for a form, the questions of MORE as one while they
 * stand as one.
 */
export function stillToAnswer({ saved, later, workIn }: Said, opened = false): StillOpen[] {
  const done = (key: string) =>
    later.includes(key) || saved.some((each) => standingKey(each) === key);
  const open = QUESTIONS.map(({ topic }) => topic).filter((topic) => !done(topic));
  const asOne = moreAsOne({ saved, later }, opened);
  return [
    ...(workIn === null && !later.includes('work') ? (['work'] as const) : []),
    ...open.filter((topic) => !asOne || !MORE.includes(topic)),
    ...(asOne && open.some((topic) => MORE.includes(topic)) ? (['more'] as const) : []),
  ];
}

/** How the step's questions stand, where they can work counted as one of them. */
export interface HowAnswered {
  answered: number;
  /** Left for a form to ask. */
  later: number;
  of: number;
}

/** How many of the step's questions they've answered, and how many they've left for a form. */
export function howAnswered({ saved, later, workIn }: Said): HowAnswered {
  const topics = QUESTIONS.map(({ topic }) => topic);
  const answered = topics.filter((topic) => saved.some((each) => standingKey(each) === topic));
  const left = topics.filter((topic) => later.includes(topic) && !answered.includes(topic));
  return {
    answered: answered.length + (workIn === null ? 0 : 1),
    later: left.length + (workIn === null && later.includes('work') ? 1 : 0),
    of: topics.length + 1,
  };
}
