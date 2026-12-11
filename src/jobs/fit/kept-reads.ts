import { z } from 'zod';
import type { AppDb } from '../../storage/db';
import type { CloserRead } from './closer-read';

/*
 * Their AI's closer read of a job, kept with the job and the profile it read and a stamp of each,
 * so it's shown again only while the posting and the profile are as they were: asked again, it
 * would cost the same and say much the same. Left out of a backup, as the postings it's of are.
 */

const Words = z.string().min(1).max(2_000);

/** A read as it's kept: what of it held up (`checkedRead`). */
const KeptCloserRead = z.object({
  sentences: z.array(Words).max(3),
  // A passage is the posting's own words, as long as the posting's line it's from.
  fits: z.array(z.object({ words: Words, passage: z.string().min(1).max(12_000) })).max(3),
  needs: z.array(Words).max(3),
  planted: z.array(z.object({ source: z.string(), sentence: z.string() })).max(50),
}) satisfies z.ZodType<CloserRead>;

export const KeptRead = z.object({
  /** The job and the profile, as one key (`readKey`). */
  key: z.string().min(1),
  jobId: z.string().min(1),
  profileId: z.string().min(1),
  /** The stamp of the posting it read (`KeptPosting.stamp`). */
  posting: z.string().min(1),
  /** The profile's `updatedAt` when it was read. */
  profile: z.number().int().nonnegative(),
  read: KeptCloserRead,
});
export type KeptRead = z.infer<typeof KeptRead>;

/** One key for a job and a profile: a character no id has between them, so no two meet. */
export const readKey = (jobId: string, profileId: string) => `${jobId}\u0000${profileId}`;

/** The profile a read was of, as far as telling whether it's changed. */
export interface ReadProfile {
  id: string;
  updatedAt: number;
}

export class KeptReads {
  constructor(private readonly db: AppDb) {}

  /**
   * The read of a job against a profile, where its posting (by its stamp) and the profile are as
   * they were when it was read; none where either has changed, or it was never read.
   */
  async of(jobId: string, profile: ReadProfile, posting: string): Promise<CloserRead | undefined> {
    const row = KeptRead.safeParse(await this.db.reads.get(readKey(jobId, profile.id)));
    if (!row.success) return undefined;
    const { data } = row;
    return data.posting === posting && data.profile === profile.updatedAt ? data.read : undefined;
  }

  /** Keeps a read of a job's posting, by its stamp, against a profile, in place of any before. */
  async keep(jobId: string, profile: ReadProfile, posting: string, read: CloserRead) {
    await this.db.reads.put(
      KeptRead.parse({
        key: readKey(jobId, profile.id),
        jobId,
        profileId: profile.id,
        posting,
        profile: profile.updatedAt,
        read,
      }),
    );
  }
}
