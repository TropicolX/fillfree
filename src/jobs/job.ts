import { z } from 'zod';
import type { Posting } from '../boards/posting';
import { Pay, Workplace } from './facts';
import { matchOf, placesFit } from './match';

const LONGEST_ADDRESS = 2000;
/** An address of a web page: never a script's, a file's or anything else's. */
const WebAddress = z.url({ protocol: /^https?$/ }).max(LONGEST_ADDRESS);
const Moment = z.number().int().nonnegative();

/** The most places a job's title is kept in, for the person to choose from. */
export const MOST_CHOICES = 50;
/** The longest a title, a company or a place is kept. */
export const LONGEST_WORDS = 300;

/** A posting on an employer's own board (`Posting`, in boards/posting.ts), as it's kept. */
const StoredPosting = z.object({
  board: z.enum([
    'greenhouse',
    'lever',
    'ashby',
    'workable',
    'workday',
    'recruitee',
    'teamtailor',
    'personio',
  ]),
  company: z.string().max(300).optional(),
  job: z.string().max(300).optional(),
  applying: z.boolean(),
  eu: z.literal(true).optional(),
}) satisfies z.ZodType<Posting>;

/**
 * Where a job is applied to. A board is where a job is found, never where it's applied to:
 * so a listing's own address and the employer's page for it are two
 * things, and this is the second, as far as fillfree knows it.
 */
export const Application = z.discriminatedUnion('state', [
  /** Not looked for yet. */
  z.object({ state: z.literal('unknown') }),
  /** The employer's own page for it. */
  z.object({
    state: z.literal('found'),
    posting: StoredPosting,
    /** The application form's address on the employer's board. */
    address: WebAddress,
    /**
     * The listing was the employer's own, its board was looked up, the person's AI found it with
     * a web search (and the board confirmed it), or the person gave it.
     */
    from: z.enum(['listing', 'lookup', 'search', 'person']),
    at: Moment,
  }),
  /** The employer lists the title in several places, and which is theirs is the person's to say. */
  z.object({
    state: z.literal('several'),
    choices: z
      .array(
        z.object({
          posting: StoredPosting,
          title: z.string().max(LONGEST_WORDS),
          place: z.string().max(LONGEST_WORDS),
        }),
      )
      .min(2)
      .max(MOST_CHOICES),
    at: Moment,
  }),
  /** Looked for, and on none of the boards fillfree can ask. */
  z.object({ state: z.literal('missing'), at: Moment }),
]);
export type Application = z.infer<typeof Application>;

/** A source's own name for a listing: on some, where it is on the site, so as long as an address. */
const SourceId = z.string().min(1).max(LONGEST_ADDRESS);

/** One listing of a job on a source: the source, its own name for it, and its address there. */
const Listed = z.object({
  source: z.string().min(1).max(60),
  sourceId: SourceId,
  listing: WebAddress,
});
export type Listed = z.infer<typeof Listed>;

/** The most other sources a job is kept as listed on. */
export const MOST_LISTINGS = 20;

/** The source a job saved from the page it was on is kept under (`src/tracker/saved-job.ts`). */
export const SAVED_FROM_PAGE = 'page';

/** A listing's name in the jobs table's index of every listing: its source's, then its own. */
export const listedKey = ({ source, sourceId }: { source: string; sourceId: string }) =>
  `${source}|${sourceId}`;

/**
 * A job on the job board (`src/job-board/`), by its listing's name (`listedKey`). It keeps this ID
 * once it's opened or queued and so kept, as its address and its place on the page go by it.
 */
export const boardId = (listed: string) => `board|${listed}`;

/** The listing a board job's ID is made of (`boardId`): none for any other's. */
export const listingIn = (id: string): string | undefined =>
  foundOnBoard({ id }) ? id.slice(boardId('').length) : undefined;

/** Whether a job, kept or not, was found on the job board. */
export const foundOnBoard = ({ id }: { id: string }) => id.startsWith('board|');

/**
 * A job fillfree knows of: a listing, from wherever it was found, and where it's applied to.
 * A source names each of its listings its own way, and that name is what keeps one listing one
 * job however often it's seen. The same job from another source is kept with it (`alsoOn`).
 */
export const JobFields = z.object({
  id: z.string().min(1),
  createdAt: Moment,
  updatedAt: Moment,
  /** Where fillfree learned of it: a feed's name, an employer's board, or a page the person saved. */
  source: z.string().min(1).max(60),
  /** The listing as its source names it. */
  sourceId: SourceId,
  title: z.string().min(1).max(300),
  company: z.string().max(300),
  /** Where the source says the job is, in its own words. */
  place: z.string().max(300).default(''),
  /** The listing's own address on its source, which it's shown from, with the source's name. */
  listing: WebAddress,
  /** When its source says it was posted, where it says (`facts.ts`). */
  postedAt: Moment.optional(),
  /** How it's worked, where its source says: remote, hybrid or on site. */
  workplace: Workplace.optional(),
  /** What it pays, where its listing says. */
  pay: Pay.optional(),
  application: Application.default({ state: 'unknown' }),
  /**
   * The same job on other sources, each kept for its own link back and its source's name, as some
   * sources' terms ask (`SourceTerms.linksBack`).
   */
  alsoOn: z.array(Listed).max(MOST_LISTINGS).default([]),
});

/**
 * A job, with what the jobs table finds it by worked out from it on every write, a restored
 * backup's included, so neither is ever stale: its key for the same job elsewhere (`matchOf`),
 * and the name of every listing it's kept as (`listedKey`).
 */
export const Job = JobFields.transform((job) => ({
  ...job,
  match: matchOf(job),
  listed: [job, ...job.alsoOn].map(listedKey),
}));
export type Job = z.infer<typeof Job>;
export type JobInput = Omit<z.input<typeof Job>, 'id' | 'createdAt' | 'updatedAt'>;

/** A listing as a source gives it: a job, less what fillfree finds out for itself. */
export type Listing = Omit<JobInput, 'application' | 'alsoOn'>;

/** A listing, with the others of the same job where its source knows of them. */
export type WithOthers<T> = T & { alsoOn?: readonly Listed[] };

/** Whether a kept job has a listing on a source. */
const isOn = (job: Job, source: string): boolean =>
  [job, ...job.alsoOn].some((each) => each.source === source);

/**
 * Whether a kept job is a listing's: it's kept as that, or as one of the others of the same job and
 * as no other on the listing's own source, as one source's two listings are two jobs.
 */
export const isKeptAs = (job: Job, { alsoOn = [], ...listing }: WithOthers<Listed>): boolean =>
  job.listed.includes(listedKey(listing)) ||
  (!isOn(job, listing.source) && alsoOn.some((one) => job.listed.includes(listedKey(one))));

/**
 * Whether a kept job and a listing with its company and title (`match`) can be one job: from
 * other sources, as one source's two listings are two jobs, and in a place that can be the same.
 */
export function canBeOne(
  job: Job,
  { source, place, alsoOn = [] }: WithOthers<Pick<Listing, 'source' | 'place'>>,
): boolean {
  const theirs = [source, ...alsoOn.map((each) => each.source)];
  return (
    job.alsoOn.length + theirs.length <= MOST_LISTINGS &&
    !theirs.some((each) => isOn(job, each)) &&
    placesFit(job.place, place ?? '')
  );
}

/** A kept job with more listings of it, on sources it has none on, as far as there's room. */
export function withListings<T extends Job>(job: T, more: readonly Listed[]): T {
  const others = more.filter(({ source }) => !isOn(job, source));
  const added = others.slice(0, MOST_LISTINGS - job.alsoOn.length);
  return {
    ...job,
    alsoOn: [...job.alsoOn, ...added],
    listed: [...job.listed, ...added.map(listedKey)],
  };
}
