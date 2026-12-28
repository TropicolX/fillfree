import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { ASKED_BY } from './ask';
import { shapeOf } from './site-pages';

/*
 * The sites that have jobs of their own, by what their pages told search engines when Common Crawl
 * read them. Web Data Commons takes that data out of a crawl once a year, and its newest is of the
 * end of 2024: a careers site is still there two years on far more often than any job on it. The
 * pages with job postings are in 14 files of some 300 MB each. A line says one thing: what it's of,
 * which property, what that is, and the page that says it. A site's lines are all in one file, and a
 * page's are together.
 */

const RELEASE = '2024-12';
/** The files, by their names. */
export const PARTS: readonly string[] = Array.from({ length: 14 }, (_, i) => `part_${String(i)}`);
const addressOf = (part: string) =>
  `https://data.dws.informatik.uni-mannheim.de/structureddata/${RELEASE}/quads/classspecific/JobPosting/${part}.gz`;

/** A site as the crawl saw it. */
export interface Seen {
  host: string;
  /** One of its pages with a job on it. */
  page: string;
  /** How many jobs were on its pages. */
  jobs: number;
  /** How many each company had, by its name in lower case. */
  companies: Map<string, number>;
  /** How many of the pages were written each way (`shapeOf`), of the first `MOST_SHAPES` ways. */
  shapes: Map<string, number>;
}
/** A site can have a folder of its own for each job. */
const MOST_SHAPES = 100;

/** What a page says of one thing on it: a job, or who's hiring for it. */
interface Thing {
  isJob?: true;
  name?: string;
  /** Who's hiring: another thing's name on the page, or theirs in words. */
  hiring?: string;
}

const WORDS = /^"((?:[^"\\]|\\.)*)"/;
/** What a line says in words. One that can't be undone is as it's written. */
function wordsIn(said: string): string | undefined {
  const [, words] = WORDS.exec(said) ?? [];
  if (words === undefined) return undefined;
  try {
    return String(JSON.parse(`"${words.replaceAll('\t', ' ')}"`));
  } catch {
    return words;
  }
}

/** Adds what a line says of a thing. */
function add(thing: Thing, property: string, said: string): void {
  if (property === 'type') {
    if (said.endsWith('/JobPosting>')) thing.isJob = true;
  } else if (property === 'hiringOrganization') {
    thing.hiring ??= wordsIn(said) ?? said;
  } else {
    thing.name ??= wordsIn(said);
  }
}
const NEEDED = new Set(['type', 'name', 'hiringOrganization']);

/** The sites there are in one of the files. */
export async function sitesIn(part: string, send: typeof fetch = fetch): Promise<Seen[]> {
  const answer = await send(addressOf(part), { headers: { 'user-agent': ASKED_BY } });
  if (!answer.ok || answer.body === null) throw new Error(`HTTP ${String(answer.status)}`);

  const sites = new Map<string, Seen>();
  let page = '';
  let things = new Map<string, Thing>();
  /** Counts a page's jobs, once all of it is read. */
  const count = () => {
    const jobs = [...things.values()].filter(({ isJob }) => isJob === true);
    if (jobs.length === 0 || !URL.canParse(page)) return;
    // Written out anew: words cut from a file keep the piece of it they were in.
    const { host, href } = new URL(page);
    const site: Seen = sites.get(host) ?? {
      host,
      page: href,
      jobs: 0,
      companies: new Map(),
      shapes: new Map(),
    };
    sites.set(host, site);
    const shape = shapeOf(href);
    if (site.shapes.size < MOST_SHAPES || site.shapes.has(shape)) {
      site.shapes.set(shape, (site.shapes.get(shape) ?? 0) + 1);
    }
    for (const { hiring = '' } of jobs) {
      const company = (things.get(hiring)?.name ?? (hiring.startsWith('_:') ? '' : hiring))
        .toLowerCase()
        .trim();
      site.jobs += 1;
      if (company !== '') site.companies.set(company, (site.companies.get(company) ?? 0) + 1);
    }
  };
  const readLine = (line: string) => {
    const from = line.indexOf(' <');
    const to = line.indexOf('> ', from);
    const start = line.lastIndexOf(' <');
    const property = line.slice(
      Math.max(line.lastIndexOf('/', to), line.lastIndexOf('#', to)) + 1,
      to,
    );
    if (!NEEDED.has(property)) return;
    const on = line.slice(start + 2, line.lastIndexOf('>'));
    if (on !== page) {
      count();
      page = on;
      things = new Map();
    }
    const of = line.slice(0, from);
    const thing = things.get(of) ?? {};
    things.set(of, thing);
    add(thing, property, line.slice(to + 2, start));
  };

  const decoder = new TextDecoder();
  let rest = '';
  await pipeline(answer.body, createGunzip(), async (chunks) => {
    for await (const chunk of chunks as AsyncIterable<Buffer>) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) readLine(line);
    }
  });
  readLine(rest);
  count();
  return [...sites.values()];
}
