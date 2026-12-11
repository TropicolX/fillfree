import { z } from 'zod';
import { ask } from '../boards/lookup';
import { factsOf, secondsOf, type Workplace } from '../jobs/facts';
import { saysWhere } from './says-where';
import { EVERY_20_MINUTES, listingOf, type Source } from './source';

/*
 * Hacker News' monthly "Ask HN: Who is hiring?" thread as a source of the feed (SPEC
 * 4.3), read from Algolia's API for Hacker News: no key, at most 10,000 requests an hour,
 * and two a refresh here. Each post at the top of the thread is a
 * job, its first line read as "Company | Role | Place | ...", as the thread asks posts to start.
 */

const ALGOLIA = 'https://hn.algolia.com/api/v1';

/** The threads the "whoishiring" account starts, newest first, as Algolia gave them on 2026-12-02. */
const Threads = z.object({
  hits: z.array(z.object({ objectID: z.string(), title: z.string().nullish() })),
});
/** A thread with its posts, as Algolia gave one on 2026-12-02. */
const Thread = z.object({
  children: z.array(
    z
      .object({
        id: z.number().int().positive(),
        text: z.string().nullish(),
        created_at_i: z.unknown().optional(),
      })
      .loose(),
  ),
});

/** The HTML entities Hacker News writes posts with. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** A post's HTML as plain words: no tags, its entities as the characters they stand for. */
function wordsOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name.startsWith('#')) {
        const point = /^#x/i.test(name)
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
        // Past the last character there is, it's left as written: anyone writes these posts.
        return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** A part of a post's first line that says how it's worked, or what it pays: never the job. */
const NOT_THE_JOB =
  /^(remote|onsite|on-site|on site|hybrid|in office|full[- ]?time|part[- ]?time|contract(or)?|freelance|intern(ship)?s?|visa\b.*|no visa.*|equity.*|salary.*)$/i;
const MONEY = /[$€£¥]|\b\d+\s?k\b/i;
const ADDRESS = /^(https?:\/\/|www\.)\S+$/i;
/** Words that name a job, so the part that holds one is the job, wherever it is in the line. */
const ROLE =
  /\b(engineers?|developers?|designers?|managers?|scientists?|analysts?|leads?|head|directors?|architects?|administrators?|specialists?|consultants?|recruiters?|writers?|editors?|researchers?|founding|cto|vp|officers?|operations|support|success|planners?|technicians?|accountants?|counsel|associates?|coordinators?|representatives?|devops|sre|qa|testers?|marketers?|marketing|sales|product|roles?|positions?|hands?)\b/i;

/**
 * The ways of working a post's first line can say, the one that lets most people apply first: a
 * post open to remote and on site is one they can do from home.
 */
const WORKING: readonly (readonly [Workplace, string])[] = [
  ['remote', 'remote'],
  ['hybrid', 'hybrid'],
  ['onsite', 'on-?\\s?site|in[- ](?:office|person)'],
];

/**
 * Each way of working as words that say it, and words that say no to it, before or after:
 * "no remote", "non-remote", "Remote: No", "Remote? No".
 */
const SAYS = WORKING.map(([way, words]) => ({
  way,
  says: new RegExp(`\\b(?:${words})\\b`, 'i'),
  not: new RegExp(
    `\\b(?:no|not|non)[- ](?:${words})\\b|\\b(?:${words})\\s*[:?]?\\s*(?:no|not possible|n/a)\\b`,
    'i',
  ),
}));

/** How a post's parts say it's worked, other than its job's: nothing where they don't say. */
const workingIn = (parts: readonly string[]): Workplace | undefined =>
  SAYS.find(({ says, not }) => parts.some((part) => says.test(part) && !not.test(part)))?.way;

/** A part that could be the job: not how it's worked, what it pays, or an address. */
const couldBeTheJob = (part: string) =>
  !NOT_THE_JOB.test(part) && !MONEY.test(part) && !ADDRESS.test(part);

/**
 * A post read as who's hiring for what and where, and how it's worked where its first line says;
 * nothing for one not in the thread's form. Posts
 * put the job and the place in either order, so the job is the part with a word that names one,
 * and the place is a part that says where (`saysWhere`): a way of working, a country or a US
 * state. A town alone, or a stack, isn't taken for a place, the cautious side.
 */
export function postedJob(
  html: string,
): { company: string; title: string; place: string; workplace?: Workplace } | undefined {
  const [first = ''] = html.split(/<p>/i);
  const parts = wordsOf(first)
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const [named, ...rest] = parts;
  // Its Y Combinator batch isn't part of its name: "Northwind (YC S21)" is Northwind.
  const company = named?.replace(/\s*\(YC [^)]*\)/i, '').trim();
  if (company === undefined || company === '' || rest.length === 0 || company.length > 80) {
    return undefined;
  }
  const title =
    rest.find((part) => ROLE.test(part) && couldBeTheJob(part)) ??
    rest.find((part) => couldBeTheJob(part) && !saysWhere(part));
  const place = rest.find((part) => part !== title && saysWhere(part)) ?? '';
  const workplace = workingIn(rest.filter((part) => part !== title));
  return {
    company,
    title: title ?? 'Open roles',
    place,
    ...(workplace !== undefined && { workplace }),
  };
}

/** The newest "Who is hiring?" thread's posts, as a source of the feed. */
export const WHO_IS_HIRING: Source = {
  id: 'hn-who-is-hiring',
  key: 'hn-who-is-hiring',
  terms: {
    name: 'Hacker News',
    linksBack: false,
    fetchEvery: EVERY_20_MINUTES,
    key: 'none',
    // Each job links to its post: an employer's link, where there is one, is in its words.
    links: 'listing',
  },
  async jobs(send = fetch) {
    const threads = Threads.safeParse(
      await ask(`${ALGOLIA}/search_by_date?tags=story,author_whoishiring&hitsPerPage=10`, send),
    ).data;
    const newest = threads?.hits.find(({ title }) => /^ask hn: who is hiring\?/i.test(title ?? ''));
    if (newest === undefined) return [];
    const thread = Thread.safeParse(
      await ask(`${ALGOLIA}/items/${encodeURIComponent(newest.objectID)}`, send),
    ).data;
    return (thread?.children ?? []).flatMap(({ id, text, created_at_i: postedAt }) => {
      // A post taken down has no words, and one that can't be read is passed over: anyone
      // writes these, and one is no reason to lose the thread's others.
      let job: ReturnType<typeof postedJob>;
      try {
        job = text === null || text === undefined ? undefined : postedJob(text);
      } catch {
        job = undefined;
      }
      if (job === undefined) return [];
      const listing = listingOf({
        source: 'hn-who-is-hiring',
        sourceId: String(id),
        ...job,
        listing: `https://news.ycombinator.com/item?id=${String(id)}`,
        ...factsOf({ postedAt: secondsOf(postedAt) }),
      });
      // The post is the job's posting, its first line and all.
      return listing === undefined ? [] : [{ ...listing, posting: [{ markup: text ?? '' }] }];
    });
  },
};
