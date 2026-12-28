import { startupJobsId } from '../boards/startup-jobs';
import { listedKey } from '../jobs/job';
import { companyKey, matchOf } from '../jobs/match';
import type { AppDb } from '../storage/db';
import { packed, type BoardFile } from './file';
import type { EmployerJobs } from './job';
import type { PlaceFile } from './kept';
import { EVERYWHERE } from './places';
import { type KeptStartupJob, STARTUP_JOBS, startupJobsChangedAt } from './startup-jobs';

/*
 * Startup Jobs' jobs as the Jobs page reads them: a file like the hosted ones, made from what this
 * browser keeps, so they're listed, searched and fitted as the others are.
 */

/** Its jobs as they were at a moment. */
export interface StartupJobsFile extends PlaceFile {
  /** When they last changed: 0 before any came. */
  at: number;
}

/** Its jobs as they're kept, by their employers. */
export function employersOf(kept: readonly KeptStartupJob[]): EmployerJobs[] {
  const held = new Map<string, EmployerJobs & { jobs: EmployerJobs['jobs'][number][] }>();
  for (const { employer, job } of kept) {
    const its = held.get(employer.name) ?? {
      employer: { board: STARTUP_JOBS, ...employer },
      jobs: [],
    };
    its.jobs.push(job);
    held.set(employer.name, its);
  }
  return [...held.values()];
}

/** Its jobs as they're kept now: what was `read` before, where they haven't changed since. */
export const startupJobsFile = (db: AppDb, read?: StartupJobsFile): Promise<StartupJobsFile> =>
  db.transaction('r', db.board, db.startupJobs, async () => {
    const at = await startupJobsChangedAt(db);
    if (read?.at === at) return read;
    const held = employersOf(await db.startupJobs.toArray());
    return { of: String(at), at, file: packed(held) };
  });

const codesIn = (countries: string) => (countries === '' ? [] : countries.split(' '));

/**
 * Its jobs in the places chosen, less those the hosted files have as well: a job there is on its
 * employer's own board as a rule, with the way to apply. The same title at the same company is the
 * same job where a country is the same too, or where either says none. One they've kept, by its
 * listing's name (`listedKey`), stays, or it would leave the list with all they've made for it.
 */
export function besides(
  file: BoardFile,
  places: readonly string[],
  others: readonly BoardFile[],
  kept: ReadonlySet<string> = new Set(),
): BoardFile {
  const named = new Set(file.employers.map((employer) => companyKey(employer?.company ?? '')));
  /** The countries each job's in, by its match, at the companies in both. */
  const there = new Map<string, string[][]>();
  for (const { employers, jobs } of others) {
    const both = employers.map((employer) =>
      employer !== undefined && named.has(companyKey(employer.company)) ? employer.company : '',
    );
    for (const [of, , title, , countries] of jobs) {
      const company = both[of] ?? '';
      if (company === '') continue;
      const match = matchOf({ company, title });
      there.set(match, [...(there.get(match) ?? []), codesIn(countries)]);
    }
  }
  const isHere = (codes: readonly string[]) =>
    places.includes(EVERYWHERE) || codes.some((code) => places.includes(code));
  return {
    ...file,
    jobs: file.jobs.filter(([of, job, title, , countries]) => {
      const codes = codesIn(countries);
      if (!isHere(codes)) return false;
      const listed = { source: STARTUP_JOBS, sourceId: startupJobsId(job) ?? job };
      if (kept.has(listedKey(listed))) return true;
      const same = there.get(matchOf({ company: file.employers[of]?.company ?? '', title })) ?? [];
      return !same.some(
        (its) => its.length === 0 || codes.length === 0 || its.some((code) => codes.includes(code)),
      );
    }),
  };
}
