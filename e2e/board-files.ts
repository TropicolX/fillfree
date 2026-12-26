import type { BrowserContext } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { packed } from '../src/job-board/file';
import type { BoardJob, EmployerJobs } from '../src/job-board/job';
import { asksOf } from '../src/jobs/fit/asks';
import { JOB_BOARD } from './fixtures';

/* The job board's files as they're hosted, stood in for: an index, and the files of the places
   that have jobs here. Every employer and job is made up. */

const HOUR = 3_600_000;
const NOW = Math.floor(Date.now() / HOUR) * HOUR;

/** How many jobs the index says there are. */
const ALL = 39_805;
/** How many it says each place has, whether or not there's a file of them here. */
const COUNTS: Record<string, number> = {
  everywhere: ALL,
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
  const by = EMPLOYERS.map((company, at) => ({
    employer: { board: 'lever' as const, name: `made-up-${String(at)}`, company },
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

/** Hosts the board: gives what was asked for, and a way to hold or fail the files. */
export async function hostBoard(
  context: BrowserContext,
  files: Record<string, EmployerJobs[]>,
  { until }: { until?: (name: string) => Promise<'fails' | undefined> } = {},
): Promise<string[]> {
  const asked: string[] = [];
  const places = Object.fromEntries(
    [...new Set([...Object.keys(COUNTS), ...Object.keys(files)])].map((place) => [
      place,
      {
        jobs: COUNTS[place] ?? files[place]?.reduce((sum, { jobs }) => sum + jobs.length, 0) ?? 0,
        file: `${place}-0123456789ab.json.gz`,
      },
    ]),
  );
  await context.route(JOB_BOARD, async (route) => {
    const name = new URL(route.request().url()).pathname.replace('/1/', '');
    asked.push(name);
    if ((await until?.(name)) === 'fails') {
      await route.fulfill({ status: 503, body: '' });
    } else if (name === 'index.json') {
      await route.fulfill({ json: { at: NOW, jobs: ALL, places } });
    } else {
      await route.fulfill({
        contentType: 'application/gzip',
        body: gzipSync(JSON.stringify(packed(files[name.slice(0, name.indexOf('-'))] ?? []))),
      });
    }
  });
  return asked;
}
