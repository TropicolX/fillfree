import type { BoardEmployer } from '../../src/job-board/job';
import { GoneFile, tableFile } from '../../src/job-board/shelf-index';
import { TableFile } from '../../src/job-board/table';
import { joined } from '../../src/job-board/table-join';
import { indexIn, open } from './check';
import { keyOf } from './collect';
import { siteOf } from './systems';

/** An employer with jobs in the files the extension downloads, how many, and one of them. */
export interface Hiring {
  employer: BoardEmployer;
  /** What it goes by on its board, or its own site where it shares a careers host with others. */
  goesBy: string;
  jobs: number;
  /** By its name on the employer's board. */
  job: string;
}

/** An employer that's told from any other by its name. */
export const onItsOwn = ({ employer, goesBy }: Omit<Hiring, 'jobs' | 'job'>): BoardEmployer => ({
  ...employer,
  name: goesBy,
});
/** What's kept of an employer is kept by this. */
export const hiringKey = (one: Omit<Hiring, 'jobs' | 'job'>): string => keyOf(onItsOwn(one));

/** Who has jobs in the files in a folder, those with the most first. */
export function hiringIn(folder: string): Hiring[] {
  const found = new Map<string, Hiring>();
  for (const { parts, gone } of Object.values(indexIn(folder).shelves)) {
    const without = gone === undefined ? [] : GoneFile.parse(open(folder, gone));
    const { table } = joined(
      parts.map(({ name }, at) => ({
        table: TableFile.parse(open(folder, tableFile(name))),
        gone: without[at] ?? [],
      })),
    );
    // An entry of the table's is one site's, though two sites' companies can have the same name.
    const counts = new Map<number, { jobs: number; job: string }>();
    for (const [index, at] of table.jobs.employer.entries()) {
      const its = counts.get(at);
      if (its === undefined) counts.set(at, { jobs: 1, job: table.jobs.job[index] ?? '' });
      else its.jobs += 1;
    }
    for (const [at, its] of counts) {
      const employer = table.employers[at];
      if (employer === undefined) continue;
      const { board, eu, name, company } = employer;
      const goesBy = board === 'careers' ? siteOf(name, its.job) : name;
      const key = JSON.stringify([board, eu, goesBy, company]);
      const before = found.get(key);
      if (before === undefined) found.set(key, { employer, goesBy, ...its });
      else before.jobs += its.jobs;
    }
  }
  return [...found.values()].toSorted((a, b) => b.jobs - a.jobs);
}
