import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { himalayasPage, himalayasPosting } from '../../src/boards/himalayas';
import { BoardEmployer, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import { payOf, secondsOf } from '../../src/jobs/facts';
import type { Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { namedInList } from './company';
import { readEntries, writeEntries, writeWhole } from './kept-files';
import { addLeads, webAddress, type Lead } from './leads';
import { ANYWHERE, countriesIn, openTo } from './open-to';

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
/** How far the reading of the feed has got, kept in a folder's `himalayas.json`. */
interface Feed {
  /** When its front was last read. */
  readAt: number;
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
  companyLogo: z.unknown().optional(),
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

/** The two names in a job's address there, where the link made from them is the feed's own. */
function namesIn(link: string): { name: string; job: string } | undefined {
  const [, name, job] = /\/companies\/([\w-]+)\/jobs\/([\w-]+)\?/.exec(link) ?? [];
  if (name === undefined || job === undefined) return undefined;
  return himalayasPage(name, job) === link ? { name, job } : undefined;
}

/** A job in the feed as it's kept, with the name it's kept by: none for one that can't be shown. */
function keptFrom(one: InFeed, now: number): [string, Kept] | undefined {
  const names = namesIn(one.applicationLink);
  if (names === undefined) return undefined;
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
  const from = one.locationRestrictions ?? [];
  const where = from.length === 0 ? ANYWHERE : openTo(countriesIn(from));
  const found = { ...workedOut(listed, company), ...where };
  // Copied out: words cut from a posting keep all of it.
  const kept = structuredClone({ company, job: { ...found, foundAt: now } });
  return [`${name}/${job}`, { ...kept, seenAt: now, until: secondsOf(one.expiryDate) }];
}

const at = (folder: string) => join(folder, 'himalayas.json');
const readFeed = (folder: string): Feed & { jobs?: Record<string, Kept> } =>
  existsSync(at(folder))
    ? (JSON.parse(readFileSync(at(folder), 'utf8')) as Feed)
    : { readAt: 0, front: [] };
/**
 * Its jobs kept there, by the two names in each one's address: "northwind/backend-engineer".
 * An earlier version kept them with the rest.
 */
const jobsAt = (folder: string) => join(folder, 'himalayas-jobs');
const readJobs = (folder: string, { jobs }: ReturnType<typeof readFeed>): Map<string, Kept> =>
  jobs === undefined ? readEntries(jobsAt(folder)) : new Map(Object.entries(jobs));

/**
 * Reads on in the feed, keeps what it finds in the folder, and says how it went.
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
  const jobs = readJobs(folder, feed);
  const leads = new Map<string, Lead>();
  let pages = 0;
  let unread: string | undefined;

  /** Reads a page and keeps its jobs: gives the names of all it has, and the next's place. */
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
      const logo = webAddress(one.companyLogo);
      const [its = ''] = name.split('/');
      if (logo !== undefined) leads.set(`himalayas:${its}`, { logo });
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
  // The jobs first: cut short between the two, the next run reads down to where this one began.
  writeEntries(jobsAt(folder), open);
  addLeads(folder, leads);
  writeWhole(at(folder), {
    readAt: now,
    front: top.links,
    // A place in it that means nothing any more is refused: then it begins again, as after its end.
    walk: walked || unread === 'HTTP 400' ? undefined : walk,
  } satisfies Feed);
  return [
    `${String(open.length)} jobs on Himalayas, ${String(jobs.size - open.length)} closed, ` +
      `${String(pages)} pages read`,
    ...(walked ? [isWhole ? '  All of it has been read again' : '  It ended early'] : []),
    ...(unread === undefined ? [] : [`  It stopped short: ${unread}`]),
  ].join('\n');
}

/** What Himalayas has, by employer: nothing once it hasn't been read for days. */
export function onHimalayas(folder: string, now: number): EmployerJobs[] {
  const feed = readFeed(folder);
  if (now - feed.readAt > KEPT_FOR) return [];
  const employers = new Map<string, { employer: BoardEmployer; jobs: BoardJob[] }>();
  for (const [names, { company, job, until = Infinity }] of readJobs(folder, feed)) {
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
