import { z } from 'zod';

/** The most of a resume's text fillfree keeps: far past any resume, short of a book. */
export const RESUME_TEXT_LIMIT = 200_000;

/**
 * What onboarding keeps about the resume it read (SPEC 4.1): the file, the profile it filled, the
 * counts the top bar rolls up ("resume read · 4 roles · 2 degrees · 23 skills"), and what code read
 * but doubts, for "check your profile". Its own module, so settings don't load the readers.
 */
export const ResumeSummary = z.object({
  fileName: z.string().max(255),
  size: z.number().int().nonnegative(),
  readAt: z.number().int().nonnegative(),
  profileId: z.string().min(1),
  counts: z.object({
    roles: z.number().int().nonnegative(),
    degrees: z.number().int().nonnegative(),
    skills: z.number().int().nonnegative(),
  }),
  unsure: z.array(
    z.object({
      // Doubts once named a role or degree by its place in the list (`experience.1.dates`). At
      // import, an entry's place and its id (`experience-1`) agree, so an old name reads as its id.
      field: z
        .string()
        .min(1)
        .transform((field) => field.replace(/^(experience|education)\.(\d+)\./, '$1.$1-$2.')),
      reason: z.string().min(1),
    }),
  ),
  /** When the person's AI filled in what code missed, once per resume (SPEC 4.1, step 3). */
  aiFilledAt: z.number().int().nonnegative().optional(),
});
export type ResumeSummary = z.infer<typeof ResumeSummary>;
