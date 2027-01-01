import {
  UNNAMED_PLACES,
  type Said,
  type Step,
  type Steps,
  type StoryFields,
  type Where,
} from '../../bank/entry';
import { labelOf } from '../../bank/label';
import { asTold, given as stepsGiven } from '../../bank/steps';
import type { Profile } from '../../profiles/profile';
import { clausesOf } from '../../questions/clauses';
import { MOST_FOLLOW_UPS } from '../../questions/gaps';
import { kindsFor } from '../../questions/themes';
import type { PillChoice } from '../../ui/components/pill-choices';
import { unplaced } from '../../writing/people';
import { sentence } from './how-you-work';

/**
 * A story as the story card gathers it (SPEC 4.14), kept as it goes so leaving half way still
 * helps the next draft: the spark picked, where it happened, and the person's own words. A piece
 * they went back and took out is there as undefined, so a save laid over the last takes it out too.
 */
export interface StoryDraft {
  spark?: string | undefined;
  where?: Where | undefined;
  words?: string | undefined;
  /** What they did, where the story didn't say ("What was your part?"). */
  part?: string | undefined;
  /** How it ended, as they tapped it ("Shipped on time"). */
  ending?: string | undefined;
  /** A rough figure they gave ("12%", "4 people"): theirs, so it reaches an answer as it is. */
  figure?: string | undefined;
  /** What fillfree heard in it that they kept on the check ("led 4 people"): each confirmed. */
  facts?: readonly string[] | undefined;
  /** Who the people in it are, as they said on the card ("A colleague"): said so, not named. */
  people?: readonly Said[] | undefined;
}

/**
 * The story with a piece of it as it's given now, undefined where it's taken out: the same story
 * where that's how it stood.
 */
export const withPiece = <Piece extends keyof StoryDraft>(
  story: StoryDraft,
  piece: Piece,
  value: StoryDraft[Piece],
): StoryDraft => (story[piece] === value ? story : { ...story, [piece]: value });

/**
 * How it ended, as the story card offers it (SPEC 4.14), and as a draft without an AI says it
 * after their words (DESIGN 6). "Not sure" keeps nothing.
 */
export const ENDINGS = [
  { words: 'Shipped on time', said: 'It shipped on time.' },
  { words: 'Late but better', said: 'It was late, but better.' },
  {
    words: 'It didn’t work and I learned something',
    said: 'It didn’t work, and I learned something.',
  },
] as const;
export const NOT_SURE = 'Not sure';

/** What a rough figure is of, each with its question and the shape of one in its box. */
export const UNITS = [
  { id: '%', words: '%', asks: 'How much?', example: '12', as: (value: string) => `${value}%` },
  {
    id: 'time',
    words: 'Time',
    asks: 'How long?',
    example: '3 weeks',
    as: (value: string) => value,
  },
  {
    id: 'money',
    words: 'Money',
    asks: 'How much?',
    example: '£2,000',
    as: (value: string) => value,
  },
  {
    id: 'people',
    words: 'People',
    asks: 'How many?',
    example: '4',
    as: (value: string) => `${value} people`,
  },
] as const;
/** The unit picked, where the pill picked is one. */
export const unitOf = (id: string | undefined) => UNITS.find((unit) => unit.id === id);
export const NO_IDEA = 'no-idea';

/** The steps that ask something, in order (DESIGN 6's story card). */
export const STORY_STEPS = ['spark', 'where', 'tell', 'gaps', 'check'] as const;
export type StoryStep = (typeof STORY_STEPS)[number];

/**
 * The steps a card has: the check of what was heard only where there's an AI to hear the story
 * (DESIGN 6).
 */
export const stepsFor = (canHear: boolean): readonly StoryStep[] =>
  canHear ? STORY_STEPS : STORY_STEPS.filter((step) => step !== 'check');

/**
 * Where it is among what the card can ask, "Step 2 of 5", at the end of its title line. Each
 * question the gaps can bring up is a step of its own, so no two questions share a number, and the
 * last is the last (DESIGN 7, "A story's count"). `gapsLeft` is how many the gaps still ask, the
 * one on show included: a piece told already isn't asked, so its step is passed over.
 */
export function stepCount(
  step: StoryStep,
  steps: readonly StoryStep[] = stepsFor(false),
  gapsLeft = MOST_FOLLOW_UPS,
): string {
  const gaps = steps.indexOf('gaps');
  const at = steps.indexOf(step);
  const extra = MOST_FOLLOW_UPS - 1;
  const passed = step === 'gaps' ? MOST_FOLLOW_UPS - gapsLeft : at > gaps ? extra : 0;
  return `Step ${String(at + 1 + passed)} of ${String(steps.length + extra)}`;
}

/** Where a story could have happened, as the card offers it, and the place each choice names. */
export interface Wheres {
  choices: readonly PillChoice[];
  whereOf: (id: string) => Where | undefined;
  /** Where it's taken to be until they say: none where the resume has no job or school. */
  first?: string;
  /** The same in words, for their AI: "Fleet planner at Kelpline Ports". */
  firstWords?: string;
}

/** The places a story can have happened that aren't a job on the resume. */
const PLACES: readonly (PillChoice & { kind: Where['kind'] })[] = [
  { id: 'school', words: UNNAMED_PLACES.school, kind: 'school' },
  { id: 'volunteering', words: UNNAMED_PLACES.volunteering, kind: 'volunteering' },
  { id: 'project', words: UNNAMED_PLACES.project, kind: 'project' },
  { id: 'outside-work', words: UNNAMED_PLACES['outside-work'], kind: 'outside-work' },
];

/**
 * Where a story could have happened, as the card offers it: each company on the resume once, the
 * job they're in or left last first, then school, volunteering, a side project and outside work.
 * It's taken to be at that first job, or at school for somebody who's had none.
 */
export function wheresFrom(profile: Profile | undefined): Wheres {
  const latest = [...(profile?.experience ?? [])].sort((a, b) => {
    const end = (job: typeof a) => (job.current ? '9999' : (job.end ?? job.start ?? ''));
    return end(b).localeCompare(end(a));
  });
  const companies = [...new Set(latest.map(({ company }) => company.trim()))].filter(
    (company) => company !== '',
  );
  const jobs = companies.map((company) => ({ id: `job:${company}`, words: company }));
  const [last] = latest.filter(({ company }) => company.trim() !== '');
  return {
    ...firstOf(last, (profile?.education ?? []).length > 0),
    choices: [...jobs, ...PLACES.map(({ id, words }) => ({ id, words }))],
    whereOf: (id) => {
      if (id.startsWith('job:')) return { kind: 'job', name: id.slice('job:'.length) };
      const place = PLACES.find((each) => each.id === id);
      return place === undefined ? undefined : { kind: place.kind, name: place.words };
    },
  };
}

/** Where a story is taken to be until they say, known by its choice, and in words. */
function firstOf(
  job: Profile['experience'][number] | undefined,
  hasSchool: boolean,
): Pick<Wheres, 'first' | 'firstWords'> {
  if (job === undefined) return hasSchool ? { first: 'school', firstWords: 'school' } : {};
  const [title, company] = [job.title.trim(), job.company.trim()];
  return {
    first: `job:${company}`,
    firstWords: title === '' ? company : `${title} at ${company}`,
  };
}

/** What was given, trimmed, or nothing where it was left empty: the bank takes no empty piece. */
const given = (words: string | undefined): string | undefined => {
  const said = words?.trim();
  return said === undefined || said === '' ? undefined : said;
};

/**
 * What a told story keeps in the answer bank (SPEC 4.14), as the card has it so far: their words
 * with their part after them, as one telling; where it was; how it ended, as the tap they gave; the
 * facts they kept on the check, and their figure, as facts they confirmed, since they kept or gave
 * them. It's named, as the Stories page lists it and the skill check offers it, by what happened:
 * the first fact heard in it, else the first clause of their words, else the spark they picked
 * (before they've told it, or where what they told has no clause, too short or one long run),
 * else their words themselves, cut to a label's length. It answers "a time when", on its
 * question's theme and its spark's (`kindsFor`), for the Stories page's coverage. Who the people in
 * it are goes as they said. Each piece is trimmed, and one left empty is left out.
 */
export function storyFields(story: StoryDraft, question?: string): StoryFields {
  const told = [given(story.words), given(story.part)].filter(
    (said): said is string => said !== undefined,
  );
  const ending = given(story.ending);
  const figure = given(story.figure);
  const heard = (story.facts ?? []).flatMap((fact) => given(fact) ?? []);
  // A part given on its own joins the story they told as a sentence of its own.
  const words = told.length > 1 ? told.map(sentence).join(' ') : (told[0] ?? '');
  return {
    label: labelOf(heard[0] ?? clausesOf(words)[0] ?? given(story.spark) ?? words),
    words,
    where: story.where ?? null,
    taps: ending === undefined ? [] : [ending],
    facts: [
      ...heard.map((text, at) => ({ id: `heard-${String(at + 1)}`, text, confirmed: true })),
      ...(figure === undefined ? [] : [{ id: 'figure', text: figure, confirmed: true }]),
    ],
    questionKinds: kindsFor(question, given(story.spark)),
    // None, once each name they'd placed is out of their words, for a save to take them out too.
    ...('people' in story ? { people: [...(story.people ?? [])] } : {}),
  };
}

/** How a step starts: a tap's all of it, and the first clause of what they said, which can be long. */
const startOf = ({ words, by }: Step): string =>
  (by === 'them' ? clausesOf(words)[0] : undefined) ?? words;

/**
 * What a story told by tapping keeps in the answer bank (SPEC 4.14, "Taps first, and the answer
 * straight after"): its three steps as one telling, and apart. It's named by the first of them. A
 * name in what they said themselves is said as "someone", as nothing more is asked of them: `known`
 * is what their profile names, which is nobody, as where it was isn't either.
 */
export function tappedFields(
  steps: Steps,
  { where, question, known = [] }: { where?: Where; question?: string; known?: readonly string[] },
): StoryFields {
  const all = stepsGiven(steps);
  const theirs = all.filter(({ by }) => by === 'them').map(({ words }) => words);
  const [first] = all;
  return {
    label: labelOf(first === undefined ? '' : startOf(first)),
    words: asTold(steps),
    where: where ?? null,
    taps: [],
    facts: [],
    questionKinds: kindsFor(question),
    people: unplaced(theirs, where === undefined ? known : [...known, where.name]).map(
      ({ name }) => ({ name, as: 'someone' }),
    ),
    steps,
  };
}
