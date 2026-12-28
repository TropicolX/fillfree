// Writes the files the extension downloads (`src/job-board`) from what a collection holds.
//
// Run: pnpm jobs:files <folder> [--fewer]
// From the folder's `held/`, `employers.json` and, where it has them, `careers/`, `himalayas.json`,
// `himalayas-jobs/`, `new-grad.json`, `registers.json` and `gazetteer.json`, it writes `files/` beside
// them: what's to be hosted, each place's file and the index of them all. A place whose jobs have
// changed a little keeps the file it had, with one of the changes beside it, so it needs the last
// `files/` too. Beside those go the same jobs on their shelves (`shelf-files.ts`). Where more than a
// fifth of the jobs are gone it writes nothing, unless `--fewer` says that's right.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { changesSince } from '../../src/job-board/changes';
import { BoardFile, LAYOUT, packed } from '../../src/job-board/file';
import { REGISTERS, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import {
  BoardIndex,
  EVERYWHERE,
  NOWHERE_SAID,
  placesFor,
  placesOf,
} from '../../src/job-board/places';
import { SHELF_FILES } from '../../src/job-board/shelf-index';
import { matchOf, placesFit } from '../../src/jobs/match';
import { onCareers } from './careers';
import { keyOf } from './collect';
import { readTowns } from './gazetteer';
import { onHimalayas } from './himalayas';
import { writeWhole } from './kept-files';
import { readHeld, readKnown } from './known';
import { licensedAmong } from './licensed';
import { LICENCE, onNewGrad } from './new-grad';
import { readRegisters } from './registers';
import { writeShelves } from './shelf-files';
import { countriesByTown } from './where';

/**
 * How they're hosted (`worker/jobs/`), as Cloudflare reads it. Any page can ask for them, so the
 * extension needs no permission to. A place's file is named by what's in it, so whoever has it needn't
 * ask again, while the index is asked about each time.
 */
const HEADERS = `/*
  Access-Control-Allow-Origin: *
/*.gz
  Cache-Control: public, max-age=31536000, immutable
/${SHELF_FILES}/words/*
  Cache-Control: public, max-age=31536000, immutable
`;

/** What's hosted is for the extension: some of the jobs may be shown there, and nowhere else. */
const ROBOTS = `User-agent: *
Disallow: /
`;

/** Changes past this share of their file's size aren't kept beside it: it's written again. */
const WORTH_REWRITING = 0.15;

/** The share of the last files' jobs there have to be for a fall to be the market's, and no fault. */
const STILL_THERE = 0.8;

/** Whether two jobs can be in one country, or a part of the world and a country in it. */
function canMeet(one: BoardJob, other: BoardJob): boolean {
  const [some, others] = [placesOf(one), placesOf(other)];
  return (
    [...some, ...others].includes(NOWHERE_SAID) ||
    placesFor(some).some((place) => others.includes(place)) ||
    placesFor(others).some((place) => some.includes(place))
  );
}

/**
 * Whether a list's job can be one of the same title that its employer's site has, by where they are.
 * One that's remote is told by its countries, as the site may give the office it's under.
 */
const canBeOne = (listed: BoardJob, own: BoardJob): boolean =>
  canMeet(listed, own) &&
  (listed.remote ||
    [listed, own].some(({ places }) => places.length === 0) ||
    listed.places.some((one) => own.places.some((other) => placesFit(one, other))));

/**
 * Some employers' jobs, less the ones that others have too: those of one title at one company, or of
 * them only the ones that are the same by more than that.
 */
function without(
  employers: readonly EmployerJobs[],
  others: readonly EmployerJobs[],
  isSame: (one: BoardJob, other: BoardJob) => boolean = () => true,
): EmployerJobs[] {
  const theirs = Map.groupBy(
    others.flatMap(({ employer: { company }, jobs }) => jobs.map((job) => ({ company, job }))),
    ({ company, job: { title } }) => matchOf({ company, title }),
  );
  return employers.map(({ employer, jobs }) => ({
    employer,
    jobs: jobs.filter((one) => {
      const alike = theirs.get(matchOf({ company: employer.company, title: one.title })) ?? [];
      return !alike.some(({ job }) => isSame(one, job));
    }),
  }));
}

/** What each employer has, by the name it's shown by. */
function heldIn(folder: string, now: number): EmployerJobs[] {
  const held = readHeld(folder);
  const known = readKnown(folder);
  // Going on without them would take every job off the board.
  if (known === undefined || held.size === 0) {
    throw new Error(
      'No employers.json or no held/ there: pnpm jobs:find and jobs:collect make them',
    );
  }
  const registers = readRegisters(folder);
  const finders = REGISTERS.map(
    (country) => [country, licensedAmong(registers[country]?.names ?? [])] as const,
  );
  const named = readTowns(folder);
  /** Their jobs, each whose list names no country, nor a part of the world, with its towns'. */
  const placed = (employers: readonly EmployerJobs[]): EmployerJobs[] =>
    employers.map(({ employer, jobs }) => ({
      employer,
      jobs: jobs.map((job) =>
        job.countries.length + job.regions.length > 0
          ? job
          : { ...job, countries: countriesByTown(job.places, named) },
      ),
    }));
  const own = placed(
    known.map((employer) => ({
      employer: { ...employer, company: employer.company ?? employer.name },
      jobs: held.get(keyOf(employer))?.jobs ?? [],
    })),
  );
  // A job in two of these is the first's. An employer's own board is asked for all of its jobs each
  // time. Its careers site is read a page at a time, so one of a title there may not be all of them.
  const careers = without(placed(onCareers(folder, now)), own);
  const shared = without(placed([...onHimalayas(folder, now), ...onNewGrad(folder, now)]), own);
  const all = [...own, ...careers, ...without(shared, careers, canBeOne)];
  return all.map(({ employer, jobs }) => {
    // Only where it has jobs, as most have none in either country.
    const entries = finders
      .filter(([country]) => jobs.some(({ countries }) => countries.includes(country)))
      .map(([country, find]) => [country, find(employer.company)] as const)
      .filter(([, entry]) => entry !== undefined);
    const licensed = entries.length > 0 && { licensed: Object.fromEntries(entries) };
    return { employer: { ...employer, ...licensed }, jobs };
  });
}

/** Each place's jobs, and everywhere's, by employer, in the employers' order. */
function byPlace(employers: readonly EmployerJobs[]): Map<string, EmployerJobs[]> {
  const places = new Map([[EVERYWHERE, employers.filter(({ jobs }) => jobs.length > 0)]]);
  for (const { employer, jobs: all } of employers) {
    const own = new Map<string, BoardJob[]>();
    for (const job of all) {
      for (const place of placesOf(job)) own.set(place, [...(own.get(place) ?? []), job]);
    }
    for (const [place, jobs] of own) {
      places.set(place, [...(places.get(place) ?? []), { employer, jobs }]);
    }
  }
  return places;
}

/** How many jobs some employers have between them. */
const countOf = (employers: readonly EmployerJobs[]) =>
  employers.reduce((count, { jobs }) => count + jobs.length, 0);

/**
 * Writes a folder's files, and says how it went. Where too many jobs are gone it's an error, unless
 * having `fewer` is said to be right.
 */
export function writeFiles(folder: string, now = Date.now(), { fewer = false } = {}): string {
  // Under its layout's number, so the next layout's can be beside it for as long as it's read.
  const to = join(folder, 'files', String(LAYOUT));
  mkdirSync(to, { recursive: true });
  const index = join(to, 'index.json');
  const last = existsSync(index)
    ? BoardIndex.parse(JSON.parse(readFileSync(index, 'utf8')))
    : undefined;
  const employers = heldIn(folder, now);
  const total = countOf(employers);
  if (!fewer && last !== undefined && total < last.jobs * STILL_THERE) {
    const fell = `${String(total)} jobs, where there were ${String(last.jobs)}`;
    throw new Error(`${fell}: the last files are left as they are`);
  }

  /** Writes a file by what's in it, so one that's the same has the same name, and gives both. */
  const write = (name: string, data: unknown) => {
    const bytes = gzipSync(JSON.stringify(data), { level: 9 });
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const file = `${name}-${hash}.json.gz`;
    writeFileSync(join(to, file), bytes);
    return { file, size: bytes.length };
  };

  const places: BoardIndex['places'] = {};
  let rewritten = 0;
  for (const [place, held] of [...byPlace(employers)].sort(([a], [b]) => a.localeCompare(b))) {
    const jobs = countOf(held);
    const kept = last?.places[place]?.file;
    if (kept !== undefined && existsSync(join(to, kept))) {
      const bytes = readFileSync(join(to, kept));
      const changes = changesSince(BoardFile.parse(JSON.parse(gunzipSync(bytes).toString())), held);
      if (changes.gone.length + changes.added.jobs.length === 0) {
        places[place] = { jobs, file: kept };
        continue;
      }
      const written = write(`${place}-changes`, changes);
      if (written.size <= bytes.length * WORTH_REWRITING) {
        places[place] = { jobs, file: kept, changes: written.file };
        continue;
      }
    }
    places[place] = { jobs, file: write(place, packed(held)).file };
    rewritten += 1;
  }
  writeWhole(index, { at: now, jobs: total, places } satisfies BoardIndex);
  writeFileSync(join(folder, 'files', '_headers'), HEADERS);
  writeFileSync(join(folder, 'files', 'robots.txt'), ROBOTS);
  writeFileSync(join(folder, 'files', 'licences.txt'), LICENCE);

  // The last index's stay: someone may have fetched it a moment ago, and be about to ask for them.
  const named = new Set(
    [...Object.values(places), ...Object.values(last?.places ?? {})].flatMap(
      ({ file, changes }) => [file, changes],
    ),
  );
  for (const file of readdirSync(to)) {
    if (file.endsWith('.gz') && !named.has(file)) rmSync(join(to, file));
  }
  const count = Object.keys(places).length - 1;
  const said = `${String(total)} jobs in ${String(count)} places, ${String(rewritten)} files written whole`;
  return `${said}\n${writeShelves(folder, employers, now)}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { fewer: { type: 'boolean' } },
  });
  const [folder] = positionals;
  if (folder === undefined) {
    console.error('Which folder? It holds held/ and employers.json, and gets files/.');
    process.exit(2);
  }
  console.log(writeFiles(folder, Date.now(), values));
}
