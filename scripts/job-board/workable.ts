import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Listed } from '../../src/boards/listed';
import { postingAt } from '../../src/boards/posting';
import { Employer } from '../../src/feed/employer-board';
import type { BoardJob } from '../../src/job-board/job';
import { factsOf, momentOf } from '../../src/jobs/facts';
import { ASKED_BY, type Ask } from './ask';
import { keyOf, workedOut, type Held } from './collect';
import { namedInList } from './company';
import { webAddress } from './leads';

/*
 * Workable's feed: every job on its own job board, in one file it makes for other boards to read.
 * It's written again every hour, and may be fetched no more often than that. Employer by employer,
 * its boards stop answering after a few hundred, and there are thousands. An employer can keep its
 * jobs out of it, so the boards of those that aren't in it are still asked.
 */
const FEED = 'https://www.workable.com/boards/workable.xml';
/**
 * The most employers a run asks the names of. The host that says answers a few hundred requests in a
 * run, and the boards that aren't in the feed are on it too.
 */
const MOST_ASKED = 120;
/** How long it has to come whole, in milliseconds: it's more than a hundred megabytes. */
const LONGEST = 10 * 60 * 1000;

/** The feed's text, a piece at a time. */
export type Feed = () => Promise<AsyncIterable<string>>;

/** An employer in the feed, by its own name, and its jobs. */
interface InFeed {
  company: string;
  jobs: BoardJob[];
  /** Its website, where the feed has one. */
  site?: string;
}

/** The same, once it's known by its board's name too. */
export interface Fed {
  employer: Employer;
  jobs: BoardJob[];
  site?: string;
}

/** A file's text, a piece at a time, and the folder it's in gone once it's been read. */
async function* readOnce(folder: string, file: string): AsyncGenerator<string> {
  try {
    for await (const piece of createReadStream(file, 'utf8')) yield String(piece);
  } finally {
    await rm(folder, { recursive: true });
  }
}

/**
 * Downloads the feed, which Workable gives only compressed, and gives its text once all of it is
 * here. It's cut off after about a minute, and it takes longer than that to work out its jobs.
 */
export async function workableFeed(send: typeof fetch = fetch): Promise<AsyncIterable<string>> {
  const began = Date.now();
  const answer = await send(FEED, {
    headers: { 'accept-encoding': 'gzip', 'user-agent': ASKED_BY },
    signal: AbortSignal.timeout(LONGEST),
  });
  if (!answer.ok || answer.body === null) throw new Error(`HTTP ${String(answer.status)}`);
  const folder = await mkdtemp(join(tmpdir(), 'workable-'));
  const file = join(folder, 'feed.xml');
  try {
    await pipeline(answer.body, createWriteStream(file));
  } catch (error) {
    const why = error instanceof Error ? error.message : 'unknown';
    const seconds = Math.round((Date.now() - began) / 1000);
    // One that fails early can do so before its file is there.
    const { size } = await stat(file).catch(() => ({ size: 0 }));
    await rm(folder, { recursive: true });
    const far = `${String(Math.round(size / 1e6))} MB in ${String(seconds)} s`;
    throw new Error(`${why} after ${far}`, { cause: error });
  }
  return readOnce(folder, file);
}

/** Each job's part of the feed. One cut short is an error: the jobs not in it would look closed. */
async function* partsOf(feed: AsyncIterable<string>): AsyncGenerator<string> {
  let rest = '';
  for await (const piece of feed) {
    const parts = (rest + piece).split('</job>');
    rest = parts.pop() ?? '';
    yield* parts;
  }
  if (!rest.includes('</source>')) throw new Error('it was cut short');
}

/** What a job's part says under a name, or nothing. */
const said = (part: string, name: string): string =>
  new RegExp(`<${name}>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>`).exec(part)?.[1]?.trim() ?? '';

/** What each of its employers' keys starts with. */
const OURS = 'workable:';

/** Countries' names, by their codes. */
const COUNTRIES = new Intl.DisplayNames('en', { type: 'region' });

/** A job with another of its places, from another of its parts: as new as the newest of them. */
const alsoAt = (one: BoardJob, other: BoardJob): BoardJob => ({
  ...one,
  ...((other.postedAt ?? 0) > (one.postedAt ?? 0) && { postedAt: other.postedAt }),
  places: [...new Set([...one.places, ...other.places])],
  countries: [...new Set([...one.countries, ...other.countries])],
  regions: [...new Set([...one.regions, ...other.regions])],
  remote: one.remote || other.remote,
});

/**
 * Reads the feed's jobs, by employer: a job in several places is in it for each. Each is worked out
 * as it comes, as all their postings together would fill the memory (`collect`).
 */
async function employersIn(feed: AsyncIterable<string>): Promise<InFeed[]> {
  const employers = new Map<
    string,
    { company: string; site?: string; jobs: Map<string, BoardJob> }
  >();
  for await (const part of partsOf(feed)) {
    const title = said(part, 'title');
    const job = said(part, 'referencenumber');
    const company = namedInList({ name: said(part, 'company') });
    if (title === '' || job === '' || company === undefined) continue;
    const code = said(part, 'country');
    const country = /^[A-Z]{2}$/.test(code) ? [code] : [];
    const names = country.map((one) => COUNTRIES.of(one) ?? one);
    const place = [said(part, 'city'), said(part, 'state'), ...names]
      .filter((one) => one !== '')
      .join(', ');
    // Two employers can go by one name, and each has a site of its own.
    const website = said(part, 'website');
    const key = `${company}\n${website}`;
    const site = webAddress(website);
    const employer = employers.get(key) ?? {
      company: structuredClone(company),
      ...(site !== undefined && { site }),
      jobs: new Map<string, BoardJob>(),
    };
    employers.set(key, employer);
    const before = employer.jobs.get(job);
    const listed: Listed = {
      job,
      title,
      place,
      ...(country.length > 0 && { countries: country }),
      ...factsOf({
        postedAt: momentOf(said(part, 'date')),
        workplace: said(part, 'remote') === 'true' ? 'remote' : undefined,
      }),
      // The same in each of its parts.
      ...(before === undefined && { posting: [{ markup: said(part, 'description') }] }),
    };
    // Copied out: words cut from the feed keep the whole piece they came in.
    const found = structuredClone(workedOut(listed, company));
    employer.jobs.set(job, before === undefined ? found : alsoAt(before, found));
  }
  if (employers.size === 0) throw new Error('it had no job in it that could be read');
  return [...employers.values()].map(({ jobs, ...its }) => ({ ...its, jobs: [...jobs.values()] }));
}

/** When an employer's newest job was posted. */
const newestOf = ({ jobs }: InFeed) => Math.max(...jobs.map(({ postedAt = 0 }) => postedAt));

/**
 * The employers in Workable's feed, by key (`keyOf`). The feed doesn't give the name an employer's
 * board goes by, but a job's short address leads to it, so it's asked for once, by the employer's
 * newest job: after that, the jobs held under it tell whose they are. Where it can't be had this
 * time, or `most` others came before it, the employer is left out until it can.
 */
export async function fromWorkable(
  feed: Feed,
  before: ReadonlyMap<string, Held>,
  ask: Ask,
  most = MOST_ASKED,
): Promise<Map<string, Fed>> {
  const known = new Map<string, string>();
  for (const [key, { jobs }] of before) {
    if (!key.startsWith(OURS)) continue;
    for (const { job } of jobs) known.set(job, key.slice(OURS.length));
  }
  let asked = 0;
  const nameOf = async ({ jobs }: InFeed): Promise<string | undefined> => {
    const held = jobs.find(({ job }) => known.has(job));
    if (held !== undefined) return known.get(held.job);
    const [newest] = jobs.toSorted((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
    if (newest === undefined || asked === most) return undefined;
    asked += 1;
    const led = await ask(`https://apply.workable.com/j/${newest.job}`, 'lead');
    if (led.kind !== 'answered' || typeof led.data !== 'string') return undefined;
    return Employer.shape.name.safeParse(postingAt(led.data)?.company).data;
  };
  // Whoever posted last is asked for first, as the rest may have to wait for another run.
  const employers = (await employersIn(await feed())).sort((a, b) => newestOf(b) - newestOf(a));
  const names = await Promise.all(employers.map(nameOf));
  const fed = new Map<string, Fed>();
  employers.forEach(({ company, jobs, site }, at) => {
    const name = names[at];
    if (name === undefined) return;
    const employer: Employer = { board: 'workable', name, company };
    const same = fed.get(keyOf(employer));
    const its = same?.site ?? site;
    fed.set(keyOf(employer), {
      employer: same?.employer ?? employer,
      jobs: [...(same?.jobs ?? []), ...jobs],
      ...(its !== undefined && { site: its }),
    });
  });
  return fed;
}
