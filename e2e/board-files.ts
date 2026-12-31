import type { BrowserContext } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import type { BoardEmployer, BoardJob, EmployerJobs } from '../src/job-board/job';
import { packFile, type Shelf, tableFile } from '../src/job-board/shelf-index';
import { shelfOf } from '../src/job-board/shelves';
import { tableOf } from '../src/job-board/table';
import { wordPacksOf } from '../src/job-board/word-index';
import { asksOf } from '../src/jobs/fit/asks';
import { JOB_BOARD } from './fixtures';

/* The job board's files as they're hosted, stood in for: how many jobs each country has, and the
   shelves the jobs are on. Every employer and job is made up. */

const HOUR = 3_600_000;
const NOW = Math.floor(Date.now() / HOUR) * HOUR;

/** How many jobs the index says there are. */
const ALL = 39_805;
/** How many it says each place has, whether or not there's a file of them here. */
const COUNTS: Record<string, number> = {
  US: 21_480,
  GB: 2_720,
  IN: 2_390,
  CA: 2_150,
  DE: 1_140,
  FR: 860,
  PL: 740,
  ES: 650,
  NL: 480,
  IE: 390,
  AU: 350,
  SE: 260,
  NZ: 90,
};

const TITLES = [
  'Software Engineer',
  'Senior Frontend Engineer',
  'Backend Engineer',
  'Platform Engineer',
  'Full Stack Developer',
  'Site Reliability Engineer',
  'Data Engineer',
  'iOS Engineer',
];
const EMPLOYERS = [
  'Northwind Freight',
  'Harbour Ferries',
  'Brightwater Ports',
  'Island Lines',
  'Kestrel Cargo',
  'Saltmarsh Pilots',
  'Oakum Boats',
  'Inkwell Maps',
  'Larkspur Health',
  'Millrace Energy',
];
/** One of those companies as its board names it. */
export const madeUpName = (company: string) => `made-up-${String(EMPLOYERS.indexOf(company))}`;
const NEEDS = [
  ['TypeScript', 'React', 'Accessibility'],
  ['Go', 'PostgreSQL', 'Kubernetes'],
  ['Figma', 'Design systems', 'TypeScript'],
  ['Python', 'Airflow', 'SQL'],
];

/** `count` made-up jobs in a place, by its country's code, or open to a part of the world. */
export function madeUp(
  count: number,
  place: string,
  where: Partial<Pick<BoardJob, 'countries' | 'regions'>>,
): EmployerJobs[] {
  const by = EMPLOYERS.map((company) => ({
    employer: { board: 'lever' as const, name: madeUpName(company), company },
    jobs: [] as BoardJob[],
  }));
  for (let at = 0; at < count; at += 1) {
    const title = TITLES[at % TITLES.length] ?? '';
    const its = by[(at * 7) % by.length];
    if (its === undefined) continue;
    const needs = NEEDS[(at * 3) % NEEDS.length] ?? [];
    const asks = asksOf({ title, company: its.employer.company, place: '' }, [
      { headings: ['Requirements'], lines: [...needs] },
    ]);
    const job: BoardJob = {
      job: `${place}-${String(at)}`,
      title,
      places: [place],
      countries: [],
      regions: [],
      ...where,
      remote: at % 5 === 0,
      ...(at % 6 === 1 && { visa: 'yes' }),
      ...(at % 4 === 2 && { visa: 'no' }),
      ...(at % 6 === 3 && { relocation: true }),
      postedAt: NOW - ((at * 13) % 400) * HOUR,
      foundAt: NOW - 24 * HOUR,
      ...(asks && { asks }),
    };
    its.jobs.push(job);
  }
  return by.filter(({ jobs }) => jobs.length > 0);
}

/** Those jobs each by a title of its own, as the list has one row for a company's with the same. */
export const titledApart = (held: readonly EmployerJobs[]): EmployerJobs[] =>
  held.map(({ employer, jobs }) => ({
    employer,
    jobs: jobs.map((job) => ({ ...job, title: `${job.title} for ${job.job}` })),
  }));

/** An employer with its jobs, as they're put on a shelf one at a time. */
interface Held {
  employer: BoardEmployer;
  jobs: BoardJob[];
}

/** What's hosted of a shelf: its jobs, and its files by their names. */
interface HostedShelf {
  shelf: Shelf;
  files: ReadonlyMap<string, Uint8Array>;
}

/** Each shelf of a board with these jobs, by its name: a job in two of the lists is on it once. */
function shelvesOf(lists: readonly EmployerJobs[][]): Map<string, HostedShelf> {
  const on = new Map<string, Map<string, Held>>();
  const seen = new Set<string>();
  for (const { employer, jobs } of lists.flat()) {
    for (const job of jobs) {
      const id = `${employer.name}/${job.job}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const shelf = on.get(shelfOf(job)) ?? new Map<string, Held>();
      const held: Held = shelf.get(employer.name) ?? { employer, jobs: [] };
      held.jobs.push(job);
      on.set(shelfOf(job), shelf.set(employer.name, held));
    }
  }
  return new Map(
    [...on].map(([name, by]) => {
      const held = [...by.values()];
      const count = held.reduce((sum, { jobs: its }) => sum + its.length, 0);
      const part = {
        ...{ name: `${name}-0123456789ab`, day: '2027-03-01', jobs: count },
        packs: Math.min(1_024, Math.ceil(count / 80)),
      };
      const files = new Map<string, Uint8Array>([
        [tableFile(part.name), gzipSync(JSON.stringify(tableOf(held)))],
        ...wordPacksOf(held, part.packs).map(
          (bytes, pack) => [packFile(part.name, pack), bytes] as const,
        ),
      ]);
      return [name, { shelf: { jobs: count, parts: [part] }, files }];
    }),
  );
}

/** The file of the companies with nothing open. */
const NONE = 'none-0123456789ab.json.gz';

/** Hosts the board with these jobs, and the names of companies with `none`: gives what was asked for, and a way to hold or fail the files. */
export async function hostBoard(
  context: BrowserContext,
  jobs: Record<string, EmployerJobs[]>,
  {
    until,
    none = [],
  }: {
    until?: (name: string) => Promise<'fails' | undefined>;
    none?: readonly string[];
  } = {},
): Promise<string[]> {
  const asked: string[] = [];
  const places = Object.fromEntries(
    [...new Set([...Object.keys(COUNTS), ...Object.keys(jobs)])].map((place) => [
      place,
      COUNTS[place] ?? jobs[place]?.reduce((sum, { jobs: its }) => sum + its.length, 0) ?? 0,
    ]),
  );
  const hosted = shelvesOf(Object.values(jobs));
  const files = new Map([...hosted.values()].flatMap((shelf) => [...shelf.files]));
  files.set(NONE, gzipSync(JSON.stringify(none)));
  const shelves = Object.fromEntries([...hosted].map(([name, { shelf }]) => [name, shelf]));
  const indexes: Record<string, unknown> = {
    '/2/index.json': { at: NOW, jobs: ALL, shelves, places, none: NONE },
  };
  await context.route(JOB_BOARD, async (route) => {
    const { pathname } = new URL(route.request().url());
    const name = pathname.replace(/^\/\d\//, '');
    asked.push(name);
    const file = pathname.startsWith('/2/') ? files.get(name) : undefined;
    if ((await until?.(name)) === 'fails') {
      await route.fulfill({ status: 503, body: '' });
    } else if (indexes[pathname] !== undefined) {
      await route.fulfill({ json: indexes[pathname] });
    } else if (file === undefined) {
      await route.fulfill({ status: 404, body: '' });
    } else {
      await route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from(file) });
    }
  });
  return asked;
}
