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
    const { board, name, company, eu } = employers[at] ?? {};
    const terms = row.pop();
    const said =
      Array.isArray(terms) && terms.map((one, of) => (of % 2 === 0 ? words[Number(one)] : one));
    return JSON.stringify([board, name, company, eu, ...row, said]);
  });

/** What has changed since `file` was written, from the jobs employers have now. */
export function changesSince(file: BoardFile, now: readonly EmployerJobs[]): Changes {
  const before = saidIn(file);
  const after = saidIn(packed(now));
  const were = new Set(before);
  const are = new Set(after);
  let at = -1;
  const added = now
    .map(({ employer, jobs }) => ({
      employer,
      jobs: jobs.filter(() => {
        at += 1;
        return !were.has(after[at] ?? '');
      }),
    }))
    .filter(({ jobs }) => jobs.length > 0);
  return {
    gone: before.flatMap((said, place) => (are.has(said) ? [] : [place])),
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
    if (one[15] !== 0) {
      one[15] = one[15].map((term, at) => (at % 2 === 0 ? term + file.words.length : term));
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
