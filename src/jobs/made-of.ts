import type { AppDb } from '../storage/db';

/** Where what they make of a job is kept: an application, a resume, a letter or a story for it. */
export const MADE_IN = ['records', 'queue', 'tailorings', 'letters', 'bank'];

/** Which of some jobs they've made something of, so those aren't let go of. */
export async function madeOf(db: AppDb, ids: readonly string[]): Promise<ReadonlySet<string>> {
  const asked = new Set<string | null | undefined>(ids);
  const made = await Promise.all(
    MADE_IN.map((name) =>
      db
        .table<{ jobId?: string | null }>(name)
        .filter(({ jobId }) => asked.has(jobId))
        .toArray(),
    ),
  );
  return new Set(made.flat().flatMap(({ jobId }) => jobId ?? []));
}
