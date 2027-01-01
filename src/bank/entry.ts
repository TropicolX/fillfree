import { z } from 'zod';
import { PartialDate } from '../profiles/profile';
import { Standing } from './standing';

/**
 * Kinds of question fillfree never answers by guessing (SPEC 2.4): only an answer the person saved
 * can fill them, and without one fillfree stops and asks.
 */
export const SENSITIVE_CATEGORIES = [
  'work-authorization',
  'visa-sponsorship',
  'salary',
  'relocation',
  'start-date',
  'demographics',
  'disability',
  'veteran-status',
  // The rest of what's never guessed (2.4's wider list): a criminal record, a gap in employment.
  'never-guessed',
] as const;

export const AnswerCategory = z.enum([...SENSITIVE_CATEGORIES, 'general']);
export type AnswerCategory = z.infer<typeof AnswerCategory>;

export function isSensitive(category: AnswerCategory): boolean {
  return category !== 'general';
}

/**
 * The answer bank's shelves (SPEC 4.14): saved answers to form questions (the sensitive ones, and
 * the few common ones that aren't), stories, how they work, why they want what they want, and
 * personal bits about them.
 */
export const Shelf = z.enum(['answers', 'stories', 'how-i-work', 'why', 'about-me']);
export type Shelf = z.infer<typeof Shelf>;

const id = z.string().min(1);

/** Something an entry says, as a chip the person checks: "led 4 people". */
export const Fact = z.object({
  id,
  text: z.string().trim().min(1).max(200),
  /** Only facts the person confirmed can appear in an answer (SPEC 4.14). */
  confirmed: z.boolean().default(false),
});
export type Fact = z.infer<typeof Fact>;

/** Where something happened, by name, so it holds in every resume profile: a job at Parcel. */
export const Where = z.object({
  kind: z.enum(['job', 'school', 'project', 'volunteering', 'outside-work']),
  name: z.string().trim().min(1).max(200),
});
export type Where = z.infer<typeof Where>;

/** What the story card calls a place that isn't a job, where they give it no name of its own. */
export const UNNAMED_PLACES = {
  school: 'School',
  volunteering: 'Volunteering',
  project: 'A side project',
  'outside-work': 'Outside work',
} as const satisfies Record<Exclude<Where['kind'], 'job'>, string>;

/** Whether where something happened has a name, as "Parcel" is and "Outside work" isn't. */
export const isNamed = ({ kind, name }: Where): boolean =>
  kind === 'job' || name !== UNNAMED_PLACES[kind];

/**
 * Someone named in their words, and how fillfree says them (SPEC 4.14: "Other people's names
 * become 'a client' or 'my manager' … unless the person says otherwise"), as the person said.
 */
export const Said = z.object({
  name: z.string().trim().min(1).max(80),
  /** What a request says for them ("my manager"); their name where they keep it; null for no one. */
  as: z.string().trim().min(1).max(80).nullable(),
});
export type Said = z.infer<typeof Said>;

/** One step of a story they told by tapping, in the words of the tap or in theirs (SPEC 4.14). */
export const Step = z.object({
  words: z.string().trim().min(1).max(3_000),
  by: z.enum(['tap', 'them']),
});
export type Step = z.infer<typeof Step>;

/** What it was about, what they did and how it ended: none where they skipped it. */
export const Steps = z.object({
  started: Step.nullable(),
  did: Step.nullable(),
  ended: Step.nullable(),
});
export type Steps = z.infer<typeof Steps>;

const common = {
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  /** The profile it's offered under, or null for every profile. */
  profileId: id.nullable(),
  /** A short name for lists and for "from your story: two devs quit". */
  label: z.string().trim().max(120).default(''),
  /** The person's own words: an answer as they gave it, a story as they told it. */
  words: z.string().trim().max(10_000).default(''),
  facts: z.array(Fact).max(40).default([]),
  /** The chips they picked on a card ("growth", "remote"). */
  taps: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  /** When it happened: a year, or a year and month, or a span of them. */
  when: z
    .object({ start: PartialDate.nullable(), end: PartialDate.nullable() })
    .nullable()
    .default(null),
  where: Where.nullable().default(null),
  /** The kinds of question it answers: "leadership", "a mistake". */
  questionKinds: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  /** Who the people named in their words are, as they said: what a request says for each. */
  people: z.array(Said).max(20).default([]),
  /**
   * Their sums of money sent as they told them, not by how big they are (SPEC 4.14: "… unless
   * the person says otherwise"): off, so a request says "a sum in the thousands of pounds".
   */
  exactFigures: z.boolean().default(false),
  /** "keep private": never sent to any model (SPEC 4.14). */
  private: z.boolean().default(false),
  source: z.enum(['typed', 'spoken', 'imported', 'edited-draft']).default('typed'),
  /** The applications that used it, in the order they did. */
  uses: z.array(z.object({ applicationId: id, at: z.number().int().nonnegative() })).default([]),
};

/**
 * One thing the person told fillfree beyond their resume (SPEC 4.14). Saved answers keep the
 * question as the form asked it; reasons on the why shelf can belong to one saved job.
 */
export const BankEntry = z.discriminatedUnion('shelf', [
  z.object({
    ...common,
    shelf: z.literal('answers'),
    /** The question as a form asked it, to know it again. */
    question: z.string().trim().min(1).max(1000),
    category: AnswerCategory,
    words: z.string().trim().min(1).max(10_000),
    /** Its choice, when it answers one of onboarding's "answer once" questions (SPEC 4.1). */
    standing: Standing.nullable().default(null),
    /**
     * The company its words name as the one they were for, as they write it ("Harbour Ferries"),
     * marked as it's kept so the name is swapped on reuse (SPEC 4.14); null where they name none.
     */
    company: z.string().trim().min(1).max(300).nullable().default(null),
  }),
  z.object({
    ...common,
    shelf: z.literal('why'),
    /** The saved job these are reasons for, or null for what they want next. */
    jobId: id.nullable().default(null),
  }),
  z.object({
    ...common,
    shelf: z.enum(['stories', 'how-i-work', 'about-me']),
    /** Where a story was told by tapping, its steps (`stepsOf`). */
    steps: Steps.optional(),
  }),
]);
export type BankEntry = z.infer<typeof BankEntry>;

/** What saving an entry takes: everything but the ID and timestamps, defaults left out. */
export type BankEntryInput =
  z.input<typeof BankEntry> extends infer Entry
    ? Entry extends unknown
      ? Omit<Entry, 'id' | 'createdAt' | 'updatedAt'>
      : never
    : never;

/**
 * What the story card fills of a story's entry (SPEC 4.14), each field as it's stored: the bank
 * gives it the rest (its shelf, its profiles). How it was told is typed, unless it says: a story
 * kept from a draft they changed says so.
 */
export type StoryFields = Pick<
  Exclude<BankEntry, { shelf: 'answers' } | { shelf: 'why' }>,
  'label' | 'words' | 'where' | 'taps' | 'facts' | 'questionKinds'
> & { source?: BankEntry['source']; people?: BankEntry['people']; steps?: Steps };

/**
 * Which profiles a new entry is offered under (SPEC 4.14): what's true about the person (stories,
 * saved answers, about-me bits) goes to every profile; why and how-I-work entries to the profile in
 * use when they're made, until the person shares them.
 */
export function defaultScope(shelf: Shelf, profileInUse: string | null): string | null {
  return shelf === 'why' || shelf === 'how-i-work' ? profileInUse : null;
}
