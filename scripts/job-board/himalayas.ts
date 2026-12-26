import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { countryCodeOf } from '../../src/bank/standing';
import { himalayasPage, himalayasPosting } from '../../src/boards/himalayas';
import {
  BoardEmployer,
  type BoardJob,
  type EmployerJobs,
  type Region,
} from '../../src/job-board/job';
import { partNamed } from '../../src/job-board/places';
import { isSoftware } from '../../src/job-board/software';
import { payOf, secondsOf } from '../../src/jobs/facts';
import type { Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { namedInList } from './company';
import { writeWhole } from './known';

/*
 * Himalayas' feed: every remote job it has, in all trades, 20 to a page, the last updated first. All
 * of it is more pages than a run may ask for. So each run reads what's new at its front, and goes on
 * from where the last one got to in a walk of the whole, which is what finds the jobs that have
 * closed. Its terms let an app of ours show them, each applied to by the feed's own link.
 */
const FEED = 'https://himalayas.app/jobs/api?limit=20';
/** The most pages a run asks for: at two seconds each, less time than the employers' boards take. */
const MOST_PAGES = 1000;

/** A job as it's kept between runs. */
interface Kept {
  company: string;
  job: BoardJob;
  /** When it was last in what was read of the feed. */
  seenAt: number;
  /** When the feed says it closes, if nobody closes it before. */
  until?: number | undefined;
}
/** What's kept of the feed in a folder, in `himalayas.json`. */
interface Feed {
  /** When its front was last read. */
  readAt: number;
  /** Its software jobs, by the two names in each one's address there: "northwind/backend-engineer". */
  jobs: Record<string, Kept>;
  /** The links of the jobs at its front then, for the next run to read down to. */
  front: string[];
  /** The walk of the whole that's under way. */
  walk?: Walk | undefined;
}
/** A walk of the whole feed: when it began, and the page to go on from, until there's none. */
interface Walk {
  since: number;
  from: string | undefined;
}

const Page = z.object({ jobs: z.array(z.unknown()), nextCursor: z.string().nullish() });
const InFeed = z.object({
  title: z.string().min(1),
  companyName: z.string(),
  description: z.string(),
  /** The link it's to be applied to by, unchanged. */
  applicationLink: z.string(),
  /** The names of the countries it can be done from: none is all of them. */
  locationRestrictions: z.array(z.string()).nullish(),
  pubDate: z.unknown(),
  expiryDate: z.unknown(),
  minSalary: z.unknown(),
  maxSalary: z.unknown(),
  currency: z.unknown(),
  salaryPeriod: z.unknown(),
});
type InFeed = z.infer<typeof InFeed>;

const PERIODS: Readonly<Record<string, string>> = {
  annual: 'year',
  monthly: 'month',
  weekly: 'week',
  daily: 'day',
  hourly: 'hour',
};

/** The countries it names in full where `countryCodeOf` has their everyday names. */
const IN_FULL: Readonly<Record<string, string>> = {
  'Antigua and Barbuda': 'AG',
  'Bosnia and Herzegovina': 'BA',
  'Brunei Darussalam': 'BN',
  'Cabo Verde': 'CV',
  Congo: 'CG',
  'Congo, The Democratic Republic of the': 'CD',
  'Falkland Islands (Malvinas)': 'FK',
  'Holy See (Vatican City State)': 'VA',
  "Lao People's Democratic Republic": 'LA',
  'Palestine, State of': 'PS',
  'Russian Federation': 'RU',
  'Saint Helena, Ascension and Tristan da Cunha': 'SH',
  'Saint Kitts and Nevis': 'KN',
  'Saint Lucia': 'LC',
  'Saint Vincent and the Grenadines': 'VC',
  'Sao Tome and Principe': 'ST',
  'Svalbard and Jan Mayen': 'SJ',
  'Syrian Arab Republic': 'SY',
  'Trinidad and Tobago': 'TT',
  'Turks and Caicos Islands': 'TC',
  'Virgin Islands, British': 'VG',
  'Virgin Islands, U.S.': 'VI',
};

/** The parts of the world its lists of countries can make up, each before one it takes in. */
const PARTS = [
  ['europe', 'Europe'],
  ['EU', 'EU'],
  ['africa', 'Africa'],
  ['latam', 'Latin America'],
  ['apac', 'Asia-Pacific'],
] as const satisfies readonly (readonly [Region, string])[];
/** Those that, with North America, are the whole world. */
const WORLD = ['europe', 'africa', 'latam', 'apac'] as const;
/** The countries its list for a part may leave out: it's still the part's. */
const SPARED = new Set(['GF', 'IS', 'LI', 'NO', 'RU', 'TR']);
/** The most places a job names: past it, a list of countries says how many there are. */
const NAMED = 6;

/**
 * Where a job can be done from, by the countries it's open to: many are one of its lists for a part
 * of the world, and said as that part, so the job isn't in the file of every country there.
 */
export function openTo(
  names: readonly string[],
): Pick<BoardJob, 'countries' | 'regions' | 'places'> {
  if (names.length === 0) return { countries: [], regions: ['anywhere'], places: ['Anywhere'] };
  const named = new Map(
    names.flatMap((name) => {
      const code = countryCodeOf(name) ?? IN_FULL[name];
      return code === undefined ? [] : [[code, name] as const];
    }),
  );
  const left = new Map(named);
  const parts = PARTS.filter(([part]) => {
    const its = [...(partNamed(part) ?? [])];
    const whole = its.every((code) => named.has(code) || SPARED.has(code));
    if (!whole || !its.some((code) => left.has(code))) return false;
    for (const code of its) left.delete(code);
    return true;
  });
  const regions = parts.map(([part]) => part);
  if (named.has('US') && named.has('CA') && WORLD.every((part) => regions.includes(part))) {
    return openTo([]);
  }
  const said = parts.map(([, name]) => name);
  const countries = [...left.values()];
  const more = `${String(countries.length)} ${said.length > 0 ? 'more ' : ''}countries`;
  return {
    countries: [...left.keys()],
    regions,
    places: said.length + countries.length <= NAMED ? [...said, ...countries] : [...said, more],
  };
}

/** The two names in a job's address there, where the link made from them is the feed's own. */
function namesIn(link: string): { name: string; job: string } | undefined {
  const [, name, job] = /\/companies\/([\w-]+)\/jobs\/([\w-]+)\?/.exec(link) ?? [];
  if (name === undefined || job === undefined) return undefined;
  return himalayasPage(name, job) === link ? { name, job } : undefined;
}

/** A software job in the feed as it's kept, with the name it's kept by: none for any other. */
function keptFrom(one: InFeed, now: number): [string, Kept] | undefined {
  const names = namesIn(one.applicationLink);
  if (names === undefined || !isSoftware(one.title)) return undefined;
  const { name, job } = names;
  // One the extension wouldn't know for an employer would cost it the whole of the file it's in.
  const employer = { board: 'himalayas', name, company: namedInList({ name: one.companyName }) };
  const { company } = BoardEmployer.safeParse(employer).data ?? {};
  if (company === undefined) return undefined;
  const postedAt = secondsOf(one.pubDate);
  const pay = payOf({
    currency: one.currency,
    min: one.minSalary,
    max: one.maxSalary,
    per: PERIODS[String(one.salaryPeriod)],
  });
  const listed = {
    job,
    title: one.title,
    place: '',
    workplace: 'remote' as const,
    posting: himalayasPosting(one.description),
    ...(postedAt !== undefined && { postedAt }),
    ...(pay !== undefined && { pay }),
  };
  const found = { ...workedOut(listed, company), ...openTo(one.locationRestrictions ?? []) };
  // Copied out: words cut from a posting keep all of it.
  const kept = structuredClone({ company, job: { ...found, foundAt: now } });
  return [`${name}/${job}`, { ...kept, seenAt: now, until: secondsOf(one.expiryDate) }];
}

const at = (folder: string) => join(folder, 'himalayas.json');
const readFeed = (folder: string): Feed =>
  existsSync(at(folder))
    ? (JSON.parse(readFileSync(at(folder), 'utf8')) as Feed)
    : { readAt: 0, jobs: {}, front: [] };

/**
 * Reads on in the feed, keeps what it finds in the folder's `himalayas.json`, and says how it went.
 * A job goes once a walk of the whole hasn't come by it. One updated while a walk is under way moves
 * to the front, past what's left of the walk, so each run reads the front down to what was there the
 * last time. Where it doesn't get that far, what's between isn't known, and a new walk begins there.
 */
export async function readHimalayas(
  folder: string,
  ask: Ask,
  now = Date.now(),
  most = MOST_PAGES,
): Promise<string> {
  const feed = readFeed(folder);
  const jobs = new Map(Object.entries(feed.jobs));
  let pages = 0;
  let unread: string | undefined;

  /** Reads a page and keeps its software jobs: gives the names of all it has, and the next's place. */
  const read = async (from?: string) => {
    const place = from === undefined ? '' : `&cursor=${encodeURIComponent(from)}`;
    const answer = await ask(`${FEED}${place}`);
    pages += 1;
    const page = answer.kind === 'answered' ? Page.safeParse(answer.data).data : undefined;
    const here = (page?.jobs ?? []).flatMap((one) => InFeed.safeParse(one).data ?? []);
    // One with none is the end of it, and one with none that can be read is something else.
    if (page === undefined || (here.length === 0 && page.jobs.length > 0)) {
      const why = answer.kind === 'gone' ? 'it’s gone' : 'a page in another shape';
      unread = answer.kind === 'failed' ? answer.why : why;
      return undefined;
    }
    for (const one of here) {
      const [name, kept] = keptFrom(one, now) ?? [];
      if (name === undefined || kept === undefined) continue;
      const { foundAt = now } = jobs.get(name)?.job ?? {};
      jobs.set(name, { ...kept, job: { ...kept.job, foundAt } });
    }
    return { links: here.map((one) => one.applicationLink), next: page.nextCursor ?? undefined };
  };

  const top = await read();
  if (top === undefined) return `Himalayas’ feed couldn’t be read: ${unread ?? ''}`;
  // Down to half of what was at the front: the rest may have been updated since, or closed.
  const before = new Set(feed.front);
  const met = (links: readonly string[]) => links.filter((link) => before.delete(link)).length;
  let toMeet = before.size / 2 - met(top.links);
  let { next } = top;
  while (toMeet > 0 && next !== undefined && pages < most) {
    const here = await read(next);
    if (here === undefined) break;
    toMeet -= met(here.links);
    ({ next } = here);
  }

  let walk: Walk = (toMeet <= 0 ? feed.walk : undefined) ?? { since: now, from: next };
  while (walk.from !== undefined && unread === undefined && pages < most) {
    const here = await read(walk.from);
    if (here !== undefined) walk = { ...walk, from: here.next };
  }

  const walked = walk.from === undefined;
  const { since } = walk;
  const passedBy = [...jobs.values()].filter(({ seenAt }) => seenAt < since).length;
  // With most of them passed by, it was the feed that ended early.
  const isWhole = walked && passedBy * 2 < jobs.size;
  const open = [...jobs].filter(([, { seenAt }]) => !isWhole || seenAt >= since);
  writeWhole(at(folder), {
    readAt: now,
    jobs: Object.fromEntries(open),
    front: top.links,
    // A place in it that means nothing any more is refused: then it begins again, as after its end.
    walk: walked || unread === 'HTTP 400' ? undefined : walk,
  } satisfies Feed);
  return [
    `${String(open.length)} software jobs on Himalayas, ${String(jobs.size - open.length)} closed, ` +
      `${String(pages)} pages read`,
    ...(walked ? [isWhole ? '  All of it has been read again' : '  It ended early'] : []),
    ...(unread === undefined ? [] : [`  It stopped short: ${unread}`]),
  ].join('\n');
}

/** What Himalayas has, by employer: nothing once it hasn't been read for days. */
export function onHimalayas(folder: string, now: number): EmployerJobs[] {
  const { readAt, jobs } = readFeed(folder);
  if (now - readAt > KEPT_FOR) return [];
  const employers = new Map<string, { employer: BoardEmployer; jobs: BoardJob[] }>();
  for (const [names, { company, job, until = Infinity }] of Object.entries(jobs)) {
    if (until <= now) continue;
    const [name = ''] = names.split('/');
    const theirs = employers.get(name) ?? {
      employer: { board: 'himalayas', name, company },
      jobs: [],
    };
    theirs.jobs.push(job);
    employers.set(name, theirs);
  }
  return [...employers.values()];
}
