// Writes the files the extension downloads (`src/job-board`) from what a collection holds.
//
// Run: pnpm jobs:files <folder> [--fewer]
// From the folder's `held/`, `employers.json` and, where it has them, `systems/`, `careers/`,
// `himalayas.json`, `himalayas-jobs/`, `new-grad.json`, `registers.json` and `gazetteer.json`, it
// writes `files/` beside them, which is what's to be hosted: the jobs on their shelves
// (`shelf-files.ts`), and what's said of them all. It needs the last `files/` too, as a shelf that
// has changed a little keeps the files it had. Where more than a fifth of the jobs are gone it
// writes nothing, unless `--fewer` says that's right. What the jobs' titles are like goes in the
// folder's `titles.json` (`known-titles.ts`).
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { shownName } from '../../src/feed/add-employer';
import {
  REGISTERS,
  type AlsoThere,
  type BoardJob,
  type EmployerJobs,
} from '../../src/job-board/job';
import { isOpening } from '../../src/job-board/opening';
import { NOWHERE_SAID, partNamed, placesFor, placesOf } from '../../src/job-board/places';
import { groupNamed } from '../../src/job-board/regions';
import { goesBy } from '../../src/job-board/none-open';
import { SHELF_FILES } from '../../src/job-board/shelf-index';
import { matchOf, nameOfPlace, placesFit } from '../../src/jobs/match';
import { asRead } from './as-read';
import { onCareers, type OnCareers } from './careers';
import { keyOf, type Held } from './collect';
import { isAside, withoutItsPage } from './company';
import { readTowns } from './gazetteer';
import { onHimalayas } from './himalayas';
import { readHeld, readKnown, type Known } from './known';
import { titlesOf, writeTitles } from './known-titles';
import { licensedAmong } from './licensed';
import { LICENCE, onNewGrad } from './new-grad';
import { onSystems, type OnSystem } from './on-systems';
import { readRegisters } from './registers';
import { writeShelves } from './shelf-files';
import { countriesByTown } from './where';

/**
 * How they're hosted (`worker/jobs/`), as Cloudflare reads it. Any page can ask for them, so the
 * extension needs no permission to. A shelf's are named by what's in them, so whoever has one needn't
 * ask for it again, while the index is asked about each time. A pack of words is bytes, but goes as
 * text: that's a type Cloudflare compresses on the way.
 */
const HEADERS = `/*
  Access-Control-Allow-Origin: *
/*.gz
  Cache-Control: public, max-age=31536000, immutable
/${SHELF_FILES}/words/*
  Cache-Control: public, max-age=31536000, immutable
  Content-Type: text/plain
`;

/** What's hosted is for the extension: some of the jobs may be shown there, and nowhere else. */
const ROBOTS = `User-agent: *
Disallow: /
`;

/** Whether two jobs can be in one country, or a part of the world and a country in it. */
function canMeet(one: BoardJob, other: BoardJob): boolean {
  const [some, others] = [placesOf(one), placesOf(other)];
  return (
    [...some, ...others].includes(NOWHERE_SAID) ||
    placesFor(some).some((place) => others.includes(place)) ||
    placesFor(others).some((place) => some.includes(place))
  );
}

/** Whether two jobs are in a place that can be the same, by its name and its country. */
const inOnePlace = (one: BoardJob, other: BoardJob): boolean =>
  canMeet(one, other) &&
  one.places.some((some) => other.places.some((place) => placesFit(some, place)));

/**
 * Whether a list's job can be one of the same title that its employer's site has, by where they are.
 * One that's remote is told by its countries, as the site may give the office it's under.
 */
const canBeOne = (listed: BoardJob, own: BoardJob): boolean =>
  inOnePlace(listed, own) ||
  (canMeet(listed, own) &&
    (listed.remote || [listed, own].some(({ places }) => places.length === 0)));

/** The countries, as `nameOfPlace` has them. */
const COUNTRIES = new Set(COUNTRY_CODES.map((code) => code.toLowerCase()));
/** Whether a place's name is a town's, and not a country's or a part of the world's. */
const isTown = (name: string) =>
  name !== '' &&
  !COUNTRIES.has(name) &&
  partNamed(name) === undefined &&
  groupNamed(name) === undefined;
/** What a town that two jobs share says beside a country they do: more than all of those there are. */
const A_TOWN = 1000;

/** How near a list's job is, at the least, to one of its employer's own that can be the same one. */
const CAN_BE_ONE = 2;

/**
 * How near a list's job is to one of its employer's own: by how many of its towns are there, by name
 * before any that's written another way, then of its countries and parts of the world, with one more
 * where both are remote or neither is. With none there it may still be able to be the same job, or at
 * the least be in the same country. 0 is a job in another.
 */
function nearness(listed: BoardJob, own: BoardJob): number {
  if (!canMeet(listed, own)) return 0;
  const names = new Set(own.places.map(nameOfPlace));
  const towns = own.places.filter((place) => isTown(nameOfPlace(place)));
  const shared = listed.places.map((place) => {
    const name = nameOfPlace(place);
    if (!isTown(name)) return Number(name !== '' && names.has(name));
    if (names.has(name)) return 2 * A_TOWN;
    return towns.some((town) => placesFit(town, place)) ? A_TOWN : 0;
  });
  const all = shared.reduce((sum, one) => sum + one, 0);
  if (all === 0 && !canBeOne(listed, own)) return 1;
  return CAN_BE_ONE + all + Number(listed.remote === own.remote);
}

/** Two of one title at one company. */
const alike = () => true;

/** A list's job that's left out, and the others' jobs that it's one of. */
interface Copy {
  there: AlsoThere;
  listed: BoardJob;
  same: readonly BoardJob[];
}

/**
 * Some employers' jobs, less the ones that others have too: those of one title at one company, or of
 * them only the ones that are the same by more than that. The ones left out go in `copies`.
 */
function without(
  employers: readonly EmployerJobs[],
  others: readonly EmployerJobs[],
  isSame: (one: BoardJob, other: BoardJob) => boolean,
  copies: Copy[] = [],
): EmployerJobs[] {
  const theirs = Map.groupBy(
    others.flatMap(({ employer: { company }, jobs }) => jobs.map((job) => ({ company, job }))),
    ({ company, job: { title } }) => matchOf({ company, title }),
  );
  return employers.map(({ employer, jobs }) => ({
    employer,
    jobs: jobs.filter((one) => {
      const named = theirs.get(matchOf({ company: employer.company, title: one.title })) ?? [];
      const same = named.map(({ job }) => job).filter((job) => isSame(one, job));
      if (same.length === 0) return true;
      const { board, name } = employer;
      copies.push({ there: { board, name, job: one.job }, listed: one, same });
      return false;
    }),
  }));
}

/** A list's job, with one of the others' that it's one of, and how near that is. */
interface Pair {
  there: AlsoThere;
  listed: BoardJob;
  job: BoardJob;
  near: number;
}

/** What a list can say of a job where its employer's own board or site doesn't. */
const besides = ({ pay, visa, relocation }: BoardJob): Partial<BoardJob> => ({
  ...(pay !== undefined && { pay }),
  ...(visa !== undefined && { visa }),
  ...(relocation !== undefined && { relocation }),
});

/** The lists that have a job too, and what they say of it. */
interface OnLists {
  also: AlsoThere[];
  said: Partial<BoardJob>;
}

/**
 * The lists that have each job too, from their copies of it. A copy goes with one of the jobs it's the
 * same as that has none of its list's yet, the nearest there is, as an employer can have a title open
 * in many towns: the nearest pairs of them all first. The least near is only in the same country, as
 * each writes a town its own way ("New York, NY" and "NYC Office"). Where the jobs are all in other
 * countries it goes with none, as its link there would be to another job.
 *
 * What a copy says is only taken where neither it nor the job has another as near, as pay can differ by
 * town: one that names only its country, or a part of it, can be any of its title there, and a list can
 * have two of a title in one town. Of two lists' the nearer's is.
 */
function onListsToo(copies: readonly Copy[]): ReadonlyMap<BoardJob, OnLists> {
  const pairs = copies
    .flatMap(({ there, listed, same }): Pair[] =>
      same.map((job) => ({ there, listed, job, near: nearness(listed, job) })),
    )
    .filter(({ near }) => near > 0)
    .sort((one, other) => other.near - one.near);
  const ofCopy = Map.groupBy(pairs, ({ there }) => there);
  const ofJob = Map.groupBy(pairs, ({ job }) => job);
  const isSure = (pair: Pair) => {
    const onItsList = ofJob.get(pair.job)?.filter(({ there }) => there.board === pair.there.board);
    const others = [...(ofCopy.get(pair.there) ?? []), ...(onItsList ?? [])];
    return pair.near >= CAN_BE_ONE && others.every((one) => one === pair || one.near < pair.near);
  };
  const onEach = new Map<BoardJob, OnLists>();
  const placed = new Set<AlsoThere>();
  for (const pair of pairs) {
    const { there, listed, job } = pair;
    const { also, said } = onEach.get(job) ?? { also: [], said: {} };
    if (placed.has(there) || also.some(({ board }) => board === there.board)) continue;
    placed.add(there);
    const more = isSure(pair) && besides(listed);
    onEach.set(job, { also: [...also, there], said: { ...more, ...said } });
  }
  return onEach;
}

/** What an employer is called, as a person would write it. */
const companyRead = (name: string): string => withoutItsPage(asRead(name));

/** An employer's own list of its jobs. */
interface OwnList {
  name: string;
  /** Whether that's what the employer calls itself, and not its board's name for it as words. */
  isItsOwn: boolean;
  /** Whether everything on the list is read. */
  isRead: boolean;
}

/** Each employer's own lists, but for those that are gone, which have nothing left to read. */
const ownLists = (
  known: readonly Known[],
  held: ReadonlyMap<string, Held>,
  systems: readonly OnSystem[],
  careers: OnCareers,
): OwnList[] =>
  [
    ...known
      .map((employer) => ({ ...employer, isRead: held.has(keyOf(employer)) }))
      .filter(({ isRead, goneSince }) => isRead || goneSince === undefined)
      .map(({ name, company, isRead }) => ({
        name: company?.trim() ?? shownName(name),
        isItsOwn: company !== undefined,
        isRead,
      })),
    ...systems.map(({ employer: { company }, isNamed, isWhole }) => ({
      name: company,
      isItsOwn: isNamed,
      isRead: isWhole,
    })),
    // A careers site that's all read may still not say all it has, so it says nothing of having none.
    ...careers.unread.map((name) => ({ name, isItsOwn: true, isRead: false })),
  ].map((list) => ({ ...list, name: companyRead(list.name) }));

/**
 * The names of the employers that have nothing open: whose own lists are all read, and that have no
 * job anywhere.
 */
function noneOpenAt(lists: readonly OwnList[], all: readonly EmployerJobs[]): string[] {
  const mayHave = new Set([
    ...all.flatMap(({ employer, jobs }) => (jobs.length > 0 ? [goesBy(employer.company)] : [])),
    ...lists.flatMap(({ name, isRead }) => (isRead ? [] : [goesBy(name)])),
  ]);
  // What an employer calls itself comes last, so it's the one kept.
  const named = lists.toSorted((one, other) => Number(one.isItsOwn) - Number(other.isItsOwn));
  const names = new Map(named.map(({ name }) => [goesBy(name), name]));
  return [...names].flatMap(([by, name]) => (by === '' || mayHave.has(by) ? [] : [name])).sort();
}

interface HeldIn {
  /** What each employer has, by the name it's shown by. */
  employers: EmployerJobs[];
  /** The names of those with nothing open. */
  none: string[];
  /** What tells what a title is like: the jobs that weren't found by being like one themselves. */
  telling: EmployerJobs[];
}

function heldIn(folder: string, now: number): HeldIn {
  const held = readHeld(folder);
  const known = readKnown(folder)?.filter((employer) => !isAside(employer));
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
  const { named } = readTowns(folder);
  /** A job as it's read, with its towns' countries where its list names none. */
  const placed = (job: BoardJob): BoardJob => {
    const places = job.places.map(asRead).filter((place) => place !== '');
    const isSaid = job.countries.length + job.regions.length > 0;
    const countries = isSaid ? job.countries : countriesByTown(places, named);
    return { ...job, title: asRead(job.title), places, countries };
  };
  const allPlaced = (employers: readonly EmployerJobs[]): EmployerJobs[] =>
    employers.flatMap(({ employer, jobs }) => {
      const company = companyRead(employer.company);
      // One with no name left, such as "&nbsp;", would fail the check of the whole table it's in.
      if (company === '') return [];
      const titled = jobs.map(placed).filter(({ title }) => title !== '');
      return [{ employer: { ...employer, company }, jobs: titled }];
    });
  const read = onSystems(folder, now);
  const systems = read.filter(({ employer: { board } }) => board === 'careers');
  // A board of many employers' jobs may not have all of anyone's.
  const startups = read.filter(({ employer: { board } }) => board !== 'careers');
  const sites = onCareers(folder, now);
  const own = allPlaced([
    ...known.flatMap((employer) => {
      const its = held.get(keyOf(employer));
      const company = employer.company ?? employer.name;
      return its === undefined ? [] : [{ employer: { ...employer, company }, jobs: its.jobs }];
    }),
    ...systems,
  ]);
  // A job in two of these is the first's. An employer's own board is asked for all of its jobs each
  // time. Its careers site is read a page at a time, so one of a title there may not be all of them.
  const careers = without(allPlaced(sites.employers), own, alike);
  // One that's on a list as well says so, to be found as that list's too.
  const copies: Copy[] = [];
  const lessOwn = (employers: readonly EmployerJobs[]) =>
    without(allPlaced(employers), own, alike, copies);
  const onStartups = without(lessOwn(startups), careers, canBeOne, copies);
  const shared = lessOwn([...onHimalayas(folder, now), ...onNewGrad(folder, now)]);
  const others = without(shared, [...careers, ...onStartups], canBeOne, copies);
  const alsoOn = onListsToo(copies);
  const withLists = (job: BoardJob): BoardJob => {
    const { also, said } = alsoOn.get(job) ?? {};
    return also === undefined ? job : { ...said, ...job, also };
  };
  const all = [...own, ...careers, ...onStartups, ...others];
  const employers = all.map(({ employer, jobs: listed }) => {
    const jobs = listed.filter(({ title }) => isOpening(title)).map(withLists);
    // Only where it has jobs, as most have none in either country.
    const entries = finders
      .filter(([country]) => jobs.some(({ countries }) => countries.includes(country)))
      .map(([country, find]) => [country, find(employer.company)] as const)
      .filter(([, entry]) => entry !== undefined);
    const licensed = entries.length > 0 && { licensed: Object.fromEntries(entries) };
    return { employer: { ...employer, ...licensed }, jobs };
  });
  return {
    employers,
    none: noneOpenAt(ownLists(known, held, systems, sites), employers),
    telling: employers.filter(
      ({ employer: { board, name } }) => board !== 'careers' || !sites.inWords.has(name),
    ),
  };
}

/**
 * Writes a folder's files, and says how it went. Where too many jobs are gone it's an error, unless
 * having `fewer` is said to be right.
 */
export function writeFiles(folder: string, now = Date.now(), { fewer = false } = {}): string {
  const { employers, none, telling } = heldIn(folder, now);
  const said = writeShelves(folder, employers, now, { fewer, none });
  const to = join(folder, 'files');
  writeFileSync(join(to, '_headers'), HEADERS);
  writeFileSync(join(to, 'robots.txt'), ROBOTS);
  writeFileSync(join(to, 'licences.txt'), LICENCE);
  // Those of the layout before the shelves, a file for each place, which nothing reads now.
  rmSync(join(to, '1'), { recursive: true, force: true });
  writeTitles(folder, titlesOf(telling));
  return said;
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
