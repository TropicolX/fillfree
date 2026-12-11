import { z } from 'zod';
import { ask } from '../boards/lookup';
import { factsOf, secondsOf } from '../jobs/facts';
import { saysWhere } from './says-where';
import { EVERY_20_MINUTES, listingOf, type Source } from './source';

/*
 * Hacker News' job stories as a source of the feed (SPEC 4.3): the jobs Y Combinator's
 * companies post there, read from HN's official API, which needs no key and sets no pace.
 * Y Combinator's own jobs site isn't read: its terms bar it.
 */

const API = 'https://hacker-news.firebaseio.com/v0';
/** The most job stories read a refresh, newest first: HN keeps a few hundred, most of them old. */
const NEWEST = 40;
/** Stories asked for at once. */
const AT_ONCE = 8;

const Ids = z.array(z.number().int().positive());
/** A job story, as HN's API gave one on 2026-12-02. */
const Story = z.object({
  id: z.number().int().positive(),
  type: z.literal('job'),
  title: z.string(),
  url: z.string().optional(),
  /** Its words, as markup, where it has words of its own and not only a link. */
  text: z.string().nullish().catch(undefined),
  time: z.unknown().optional(),
  dead: z.boolean().optional(),
  deleted: z.boolean().optional(),
});

/** What a story's title says: who's hiring, for what, and where, where it says. */
export interface Hiring {
  company: string;
  title: string;
  place: string;
}

/**
 * A job story's title read as who's hiring for what: "Northwind (YC S21) Is Hiring a Fleet
 * Planner (Sweden)" is Northwind, hiring a fleet planner, in Sweden. A title that doesn't say
 * who's hiring is the job's title whole, with no company, so it never merges with another
 * source's.
 */
export function hiringIn(story: string): Hiring {
  const said = /^(.+?)\s*(?:\(YC [^)]*\))?\s+(?:is|are)\s+hiring\b[\s:,-]*(.*)$/i.exec(
    story.trim(),
  );
  if (said === null) return { company: '', title: story.trim(), place: '' };
  const [, company = '', wanted = ''] = said;
  let title = wanted.replace(/^(?:an?|for)\s+/i, '').trim();
  let place = '';
  // Where it's worked, where the title's last brackets say it.
  const where = /^(.*?)\s*\(([^)]+)\)$/.exec(title);
  if (where !== null && saysWhere(where[2] ?? '')) {
    [, title = '', place = ''] = where;
  }
  return { company: company.trim(), title: title === '' ? 'Open roles' : title, place };
}

/** Hacker News' job stories, as a source of the feed. */
export const HACKER_NEWS_JOBS: Source = {
  id: 'hacker-news',
  key: 'hacker-news',
  terms: {
    name: 'Hacker News',
    linksBack: false,
    fetchEvery: EVERY_20_MINUTES,
    key: 'none',
    // A story links to the employer's page, a page on Y Combinator's site, or to itself.
    links: 'listing',
  },
  async jobs(send = fetch) {
    const ids = (Ids.safeParse(await ask(`${API}/jobstories.json`, send)).data ?? []).slice(
      0,
      NEWEST,
    );
    const stories: z.infer<typeof Story>[] = [];
    for (let at = 0; at < ids.length; at += AT_ONCE) {
      const asked = await Promise.all(
        ids.slice(at, at + AT_ONCE).map(async (id) => ask(`${API}/item/${String(id)}.json`, send)),
      );
      for (const answer of asked) {
        const story = Story.safeParse(answer).data;
        if (story !== undefined && story.dead !== true && story.deleted !== true) {
          stories.push(story);
        }
      }
    }
    return stories.flatMap((story) => {
      const listing = listingOf({
        source: 'hacker-news',
        sourceId: String(story.id),
        ...hiringIn(story.title),
        listing: story.url ?? `https://news.ycombinator.com/item?id=${String(story.id)}`,
        ...factsOf({ postedAt: secondsOf(story.time) }),
      });
      const words = story.text ?? '';
      return listing === undefined
        ? []
        : [{ ...listing, ...(words.trim() !== '' && { posting: [{ markup: words }] }) }];
    });
  },
};
