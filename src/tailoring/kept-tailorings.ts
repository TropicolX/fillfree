import { z } from 'zod';
import type { Term as AskedTerm } from '../jobs/fit/asks';
import { readKey, type ReadProfile } from '../jobs/fit/kept-reads';
import { MOST_TEXT } from '../research/ai-hooks';
import type { AppDb } from '../storage/db';
import type { Change as TailoringChange } from './changes';
import type { Flag as LineFlag } from './traced';

/*
 * A resume tailored to a job, kept with the job and the profile it was tailored from and a stamp
 * of each, so it's shown again, with the person's choices, only while the posting and the
 * profile are as they were. Left out of a backup, as the postings it's of are.
 */

// Each limit holds whatever a tailoring can give (`tailor`): a new line is no longer than the
// profile holds where it goes (5,000 characters at most), and what's flagged in it is its words.
const Words = z.string().min(1).max(10_000);
// A passage and a term are the posting's own words, of the text a tailoring reads of it.
const Posting = z.string().min(1).max(MOST_TEXT);

const Term = z.object({
  key: Posting,
  shown: Posting,
  weight: z.number().nonnegative(),
  asked: z.boolean(),
}) satisfies z.ZodType<AskedTerm>;
const Terms = z.array(Term).max(500);

const Flag = z.union([
  z.object({ kind: z.enum(['figure', 'unsaid', 'stronger', 'more']), what: Words }),
  z.object({ kind: z.literal('unconfirmed'), what: Words, fact: Words }),
]) satisfies z.ZodType<LineFlag>;
export const Flags = z.array(Flag).max(5_000);

export const Item = z.object({ part: z.enum(['job', 'project']), id: z.string().min(1) });

const Change = z.union([
  z.object({
    kind: z.literal('order'),
    of: z.union([z.object({ part: z.literal('skills') }), Item]),
    by: Terms,
    leads: z.array(Posting).max(500),
  }),
  z.object({
    kind: z.literal('rewrite'),
    at: z.union([
      z.object({ part: z.literal('summary') }),
      Item.extend({ line: z.union([z.number().int().nonnegative(), z.literal('summary')]) }),
    ]),
    words: Words,
    answers: Posting,
    flags: Flags,
  }),
  z.object({
    kind: z.literal('story'),
    entry: z.string().min(1),
    under: Item,
    words: Words,
    answers: Posting,
    flags: Flags,
    by: Terms,
  }),
]) satisfies z.ZodType<TailoringChange>;

export const KeptTailoring = z
  .object({
    /** The job and the profile, as one key (`readKey`). */
    key: z.string().min(1),
    jobId: z.string().min(1),
    profileId: z.string().min(1),
    /** The stamp of the posting it was tailored to (`KeptPosting.stamp`). */
    posting: z.string().min(1),
    /** The profile's `updatedAt` when it was tailored. */
    profile: z.number().int().nonnegative(),
    /** When it was tailored, in milliseconds. */
    at: z.number().int().nonnegative(),
    /** The job as it's named where the kept ones are listed. */
    job: z.object({ title: z.string().min(1).max(500), company: z.string().max(500) }),
    /** Whether their AI was asked, so its lines are among the changes. */
    asked: z.boolean(),
    /** Its changes, code's first (`tailor`). */
    changes: z.array(Change).max(1_000),
    /** Whether each change is in use, in the changes' order. */
    on: z.array(z.boolean()).max(1_000),
    /** Lines of the posting written for an AI, which weren't followed. */
    planted: z.array(z.object({ source: z.string(), sentence: z.string() })).max(3),
  })
  .refine(({ changes, on }) => on.length === changes.length, {
    error: 'Each change has one switch.',
  });
export type KeptTailoring = z.infer<typeof KeptTailoring>;

/** A tailoring to keep: all of a kept one but its key, which is made from its job and profile. */
export type ToKeep = Omit<KeptTailoring, 'key' | 'changes'> & {
  changes: readonly TailoringChange[];
};

/** A job's tailoring for a profile: kept, or kept once but since out of date. */
export type Found = { kept: KeptTailoring } | { changed: true };

export class KeptTailorings {
  constructor(private readonly db: AppDb) {}

  /**
   * The tailoring of a job for a profile, where its posting (by its stamp) and the profile are as
   * they were when it was tailored; `changed` where either has changed since; none where it was
   * never tailored, or what's kept can't be read.
   */
  async of(jobId: string, profile: ReadProfile, posting: string): Promise<Found | undefined> {
    const row = KeptTailoring.safeParse(await this.db.tailorings.get(readKey(jobId, profile.id)));
    if (!row.success) return undefined;
    const { data } = row;
    return data.posting === posting && data.profile === profile.updatedAt
      ? { kept: data }
      : { changed: true };
  }

  /** Keeps a tailoring of a job for a profile, in place of any before. */
  async keep(tailoring: ToKeep): Promise<KeptTailoring> {
    const row = KeptTailoring.parse({
      ...tailoring,
      key: readKey(tailoring.jobId, tailoring.profileId),
    });
    await this.db.tailorings.put(row);
    return row;
  }

  /**
   * Keeps which of a tailoring's changes are in use, where it's kept with as many changes; else
   * nothing changes, and it says so.
   */
  async choose(jobId: string, profileId: string, on: readonly boolean[]): Promise<boolean> {
    const key = readKey(jobId, profileId);
    return this.db.transaction('rw', this.db.tailorings, async () => {
      const row = KeptTailoring.safeParse(await this.db.tailorings.get(key));
      if (!row.success || row.data.changes.length !== on.length) return false;
      await this.db.tailorings.put({ ...row.data, on: [...on] });
      return true;
    });
  }

  /** Every tailoring kept for a profile that can be read, newest first. */
  async ofProfile(profileId: string): Promise<KeptTailoring[]> {
    const rows = await this.db.tailorings.where('profileId').equals(profileId).toArray();
    return rows
      .flatMap((row) => {
        const read = KeptTailoring.safeParse(row);
        return read.success ? [read.data] : [];
      })
      .sort((one, other) => other.at - one.at);
  }
}
