import { z } from 'zod';
import { readKey, type ReadProfile } from '../jobs/fit/kept-reads';
import type { AppDb } from '../storage/db';
import { Flags, Item } from '../tailoring/kept-tailorings';
import type { Frame as LetterFrame } from './frame';
import type { From as LetterFrom } from './request';

/*
 * A cover letter for a job, kept with the job and the profile it's for and a stamp of each, as
 * they left it: its frame and paragraphs as they typed them, and beside each paragraph their AI
 * wrote, its words as written, which what they changed is measured against. Unlike a tailoring,
 * it's still theirs once the posting or the profile has changed, as their words are in it: it
 * comes back saying so. Backed up with the rest of their writing.
 */

// A paragraph as they type it: empty while they start one. A paragraph of their AI's is at most
// what a letter's request gives (`LETTER_OUTPUT_TOKENS`), well under this.
const Words = z.string().max(10_000);
// A line of the frame, as they may type it.
const Line = z.string().max(1_000);

const From = z.union([
  z.object({ part: z.enum(['opening', 'closing', 'profile']) }),
  Item,
  z.object({ part: z.literal('story'), entry: z.string().min(1), under: Item }),
]) satisfies z.ZodType<LetterFrom>;

const Frame = z.object({
  date: Line,
  to: z.array(Line).max(10),
  greeting: Line,
  signOff: Line,
  name: Line,
}) satisfies z.ZodType<LetterFrame>;

const Paragraph = z
  .object({
    /** Its words as they left them. */
    words: Words,
    /** What their AI wrote it from; none for a paragraph of their own. */
    from: From.optional(),
    /** What in its words, as their AI wrote them, isn't true where it's from. */
    flags: Flags,
    /** Its words as their AI wrote them; none for a paragraph of their own. */
    written: Words.min(1).optional(),
  })
  .refine(({ from, written }) => (from === undefined) === (written === undefined), {
    error: 'A paragraph their AI wrote has what it’s from and its words as written.',
  });
export type KeptParagraph = z.infer<typeof Paragraph>;

export const KeptLetter = z.object({
  /** The job and the profile, as one key (`readKey`). */
  key: z.string().min(1),
  jobId: z.string().min(1),
  profileId: z.string().min(1),
  /** The stamp of the posting it was written to (`KeptPosting.stamp`). */
  posting: z.string().min(1),
  /** The profile's `updatedAt` when it was written. */
  profile: z.number().int().nonnegative(),
  /** When it was written, in milliseconds. */
  at: z.number().int().nonnegative(),
  /** The job as it's named where the kept ones are listed. */
  job: z.object({
    title: z.string().min(1).max(500),
    company: z.string().max(500),
    place: z.string().max(500),
  }),
  frame: Frame,
  // A request's 2,000 tokens can't hold more than about 200 paragraphs: each takes ten or so.
  paragraphs: z.array(Paragraph).min(1).max(500),
  /** Lines of the posting written for an AI, which weren't followed. */
  planted: z.array(z.object({ source: z.string(), sentence: z.string() })).max(3),
});
export type KeptLetter = z.infer<typeof KeptLetter>;

/** A letter to keep: all of a kept one but its key, which is made from its job and profile. */
export type ToKeep = Omit<KeptLetter, 'key'>;

/** A job's letter for a profile, and whether the posting or the profile has changed since. */
export interface Found {
  letter: KeptLetter;
  changed: boolean;
}

export class KeptLetters {
  constructor(private readonly db: AppDb) {}

  /**
   * The letter for a job and a profile as they left it, with whether its posting (by its stamp)
   * or the profile has changed since it was written; none where none was kept, or what's kept
   * can't be read.
   */
  async of(jobId: string, profile: ReadProfile, posting: string): Promise<Found | undefined> {
    const row = KeptLetter.safeParse(await this.db.letters.get(readKey(jobId, profile.id)));
    if (!row.success) return undefined;
    const { data } = row;
    return {
      letter: data,
      changed: data.posting !== posting || data.profile !== profile.updatedAt,
    };
  }

  /** Every letter kept for a profile that can be read, newest first. */
  async ofProfile(profileId: string): Promise<KeptLetter[]> {
    const rows = await this.db.letters.where('profileId').equals(profileId).toArray();
    return rows
      .flatMap((row) => {
        const read = KeptLetter.safeParse(row);
        return read.success ? [read.data] : [];
      })
      .sort((one, other) => other.at - one.at);
  }

  /** Keeps a letter for a job and a profile, in place of any before. */
  async keep(letter: ToKeep): Promise<KeptLetter> {
    const row = KeptLetter.parse({ ...letter, key: readKey(letter.jobId, letter.profileId) });
    await this.db.letters.put(row);
    return row;
  }

  /**
   * Keeps their words, the frame and each paragraph's, where a letter is kept with as many
   * paragraphs; else nothing changes, and it says so.
   */
  async edit(
    jobId: string,
    profileId: string,
    { frame, words }: { frame: LetterFrame; words: readonly string[] },
  ): Promise<boolean> {
    return this.change(jobId, profileId, (letter) =>
      words.length === letter.paragraphs.length
        ? {
            ...letter,
            frame,
            paragraphs: letter.paragraphs.map((paragraph, at) => ({
              ...paragraph,
              words: words[at] ?? paragraph.words,
            })),
          }
        : undefined,
    );
  }

  /**
   * Puts one paragraph in the place of the one at `at`, the rest as they are now: one written
   * again, or the one before it put back. Nothing changes where there's no paragraph at `at`, and
   * it says so.
   */
  async place(
    jobId: string,
    profileId: string,
    at: number,
    paragraph: KeptParagraph,
  ): Promise<boolean> {
    return this.change(jobId, profileId, (letter) =>
      at >= 0 && at < letter.paragraphs.length
        ? { ...letter, paragraphs: letter.paragraphs.with(at, paragraph) }
        : undefined,
    );
  }

  /** Keeps the letter as `to` makes it, as it's kept now; none from `to` keeps nothing. */
  private change(
    jobId: string,
    profileId: string,
    to: (letter: KeptLetter) => KeptLetter | undefined,
  ): Promise<boolean> {
    return this.db.transaction('rw', this.db.letters, async () => {
      const row = KeptLetter.safeParse(await this.db.letters.get(readKey(jobId, profileId)));
      const changed = row.success ? KeptLetter.safeParse(to(row.data)) : undefined;
      if (changed?.success !== true) return false;
      await this.db.letters.put(changed.data);
      return true;
    });
  }
}
