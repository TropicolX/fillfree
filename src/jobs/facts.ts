import { z } from 'zod';

/*
 * What a source says of a job beyond its title, company and place: when it was posted, how it's
 * worked, and what it pays. Each is kept only where its source says it, in a shape read here; one
 * that can't be read is left out, never the job.
 */

/** How a job is worked, as its source says. */
export const Workplace = z.enum(['remote', 'hybrid', 'onsite']);
export type Workplace = z.infer<typeof Workplace>;

/** The spans of time pay is given for. */
export const PER = ['year', 'month', 'week', 'day', 'hour'] as const;

/** Pay as a listing gives it: a range, or one end of one, in a currency, for a span of time. */
export const Pay = z
  .object({
    /** ISO 4217: "USD", "GBP". */
    currency: z.string().regex(/^[A-Z]{3}$/),
    min: z.number().positive().optional(),
    max: z.number().positive().optional(),
    per: z.enum(PER),
  })
  .refine(({ min, max }) => (min ?? max) !== undefined && (min ?? 0) <= (max ?? Infinity));
export type Pay = z.infer<typeof Pay>;

/** What a source says of a job beyond its words, each only where it says it. */
export interface Facts {
  /** When its source says it was posted. */
  postedAt?: number;
  workplace?: Workplace;
  pay?: Pay;
}

/** Facts with only the parts there are. */
export const factsOf = ({
  postedAt,
  workplace,
  pay,
}: {
  postedAt?: number | undefined;
  workplace?: Workplace | undefined;
  pay?: Pay | undefined;
}): Facts => ({
  ...(postedAt !== undefined && { postedAt }),
  ...(workplace !== undefined && { workplace }),
  ...(pay !== undefined && { pay }),
});

/**
 * A moment a source gives: an ISO date or time, or milliseconds since 1970. Nothing for any
 * other, or one before 1970.
 */
export function momentOf(value: unknown): number | undefined {
  const at =
    typeof value === 'string' ? Date.parse(value) : typeof value === 'number' ? value : NaN;
  return Number.isSafeInteger(at) && at > 0 ? at : undefined;
}

/** A moment a source gives in seconds since 1970, as Hacker News and Remote OK do. */
export const secondsOf = (value: unknown): number | undefined =>
  typeof value === 'number' ? momentOf(value * 1000) : undefined;

/** How a job is worked, from a source's word for it: "Remote", "OnSite", "on-site", "hybrid". */
export function workplaceOf(word: unknown): Workplace | undefined {
  if (typeof word !== 'string') return undefined;
  return Workplace.safeParse(word.toLowerCase().replace(/[^a-z]/g, '')).data;
}

/** Pay from its parts as a source gives them; nothing where one can't be read, or none is given. */
export function payOf(parts: {
  currency?: unknown;
  min?: unknown;
  max?: unknown;
  /** The span it's for, in the source's words: "per-year-salary", "1 YEAR", "year". */
  per?: unknown;
}): Pay | undefined {
  const amount = (value: unknown) => (typeof value === 'number' && value > 0 ? value : undefined);
  // One span only: Ashby's "2 WEEK" or "6 MONTH" isn't a week's or a month's pay.
  const said = typeof parts.per === 'string' ? parts.per.toLowerCase() : '';
  const per = PER.find((span) => new RegExp(`^(?:per-|1 )?${span}\\b`).test(said));
  return Pay.safeParse({
    currency: typeof parts.currency === 'string' ? parts.currency.toUpperCase() : undefined,
    min: amount(parts.min),
    max: amount(parts.max),
    per,
  }).data;
}
