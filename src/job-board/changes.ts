import { z } from 'zod';
import { BoardFile, packed } from './file';
import type { EmployerJobs } from './job';

/*
 * What has changed in a file of the board's jobs since it was written. A big country's file can be
 * megabytes, and every few hours a few of its jobs come and go: so it's left as it is for a while,
 * with a small file of its changes beside it, and only that one is fetched again.
 */

export const Changes = z.object({
  /** The places in the file of the jobs that are gone, or that aren't as they were. */
  gone: z.array(z.number()),
  /** The jobs that are new, and those that changed, as they are now. */
  added: BoardFile,
});
export type Changes = z.infer<typeof Changes>;

/** All a file says of each of its jobs, in words that mean the same in another file. */
const saidIn = ({ employers, words, jobs }: BoardFile): string[] =>
  jobs.map(([at, ...row]) => {
    const { board, name, company, eu, licensed } = employers[at] ?? {};
    const terms = row.pop();
    const said =
      Array.isArray(terms) && terms.map((one, of) => (of % 2 === 0 ? words[Number(one)] : one));
    return JSON.stringify([board, name, company, eu, licensed, ...row, said]);
  });

/**
 * The places of the jobs in one file that aren't in another. A job listed twice is matched twice, so
 * a file has it as many times as its board does.
 */
function placesNotIn(said: readonly string[], others: readonly string[]): Set<number> {
  const left = new Map<string, number>();
  for (const one of others) left.set(one, (left.get(one) ?? 0) + 1);
  return new Set(
    said.flatMap((one, place) => {
      const count = left.get(one) ?? 0;
      if (count === 0) return [place];
      left.set(one, count - 1);
      return [];
    }),
  );
}

/** What has changed since `file` was written, from the jobs employers have now. */
export function changesSince(file: BoardFile, now: readonly EmployerJobs[]): Changes {
  const before = saidIn(file);
  const after = saidIn(packed(now));
  const isNew = placesNotIn(after, before);
  let at = -1;
  const added = now
    .map(({ employer, jobs }) => ({
      employer,
      jobs: jobs.filter(() => {
        at += 1;
        return isNew.has(at);
      }),
    }))
    .filter(({ jobs }) => jobs.length > 0);
  return {
    gone: [...placesNotIn(before, after)],
    added: packed(added),
  };
}

/** A file with its changes made: a file like any other, with the jobs there are now. */
export function withChanges(file: BoardFile, { gone, added }: Changes): BoardFile {
  const left = new Set(gone);
  // Its numbers are into its own lists, which come after the file's.
  const moved = added.jobs.map((row) => {
    const one: typeof row = [...row];
    one[0] += file.employers.length;
    if (one[16] !== 0) {
      one[16] = one[16].map((term, at) => (at % 2 === 0 ? term + file.words.length : term));
    }
    return one;
  });
  return {
    ...file,
    employers: [...file.employers, ...added.employers],
    words: [...file.words, ...added.words],
    jobs: [...file.jobs.filter((_, at) => !left.has(at)), ...moved],
  };
}
