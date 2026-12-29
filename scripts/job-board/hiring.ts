import type { BoardEmployer } from '../../src/job-board/job';
import { GoneFile, tableFile } from '../../src/job-board/shelf-index';
import { TableFile } from '../../src/job-board/table';
import { joined } from '../../src/job-board/table-join';
import { indexIn, open } from './check';

/** An employer with jobs in the files the extension downloads, how many, and one of them. */
export interface Hiring {
  employer: BoardEmployer;
  jobs: number;
  /** By its name on the employer's board. */
  job: string;
}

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
      const key = JSON.stringify([board, eu, name, company]);
      const before = found.get(key);
      if (before === undefined) found.set(key, { employer, ...its });
      else before.jobs += its.jobs;
    }
  }
  return [...found.values()].toSorted((a, b) => b.jobs - a.jobs);
}
