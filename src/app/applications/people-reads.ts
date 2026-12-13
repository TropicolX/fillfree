import { z } from 'zod';
import { partsHere, type Markup, type PostingPart } from '../../boards/description';
import { WHO_IS_HIRING } from '../../feed/who-is-hiring';
import { logger } from '../../lib/logger';
import { readOnce } from '../panel/read-once';
import type { Opened } from './application-view';
import type { SiteAccess } from '../../permissions/access';
import { siteOf, type Site } from '../../research/site';
import { MOST_FOUND, peopleIn, posterOn, type Found } from './posting-people';
import { peopleOnSite } from './site-people';

/*
 * Who an application's posting names to reach (DESIGN 7, "Finding who's hiring"), read as its
 * page opens: from its posting on the employer's board, as the hooks read it, and from its Hacker
 * News post where the job came from "Who is hiring?", with whoever posted it. With them, the
 * company's own site where either links to one, read for people only at a press. Each read once a
 * visit, or again after one that gave nothing.
 */

const HN_ITEM = 'https://hacker-news.firebaseio.com/v0/item';
/** How long Hacker News has to answer, in milliseconds. */
const HN_WAIT = 5000;

/**
 * A post as HN's API gave one on 2026-12-13: who posted it and its words as markup, neither on one
 * taken down; and none for a post that isn't there.
 */
const Post = z
  .object({ by: z.string().min(1).optional(), text: z.string().optional() })
  .loose()
  .nullable();
type Post = z.infer<typeof Post>;

/** A post on Hacker News, by its id; none where it's gone, or where it can't be read (logged). */
async function hackerNewsPost(id: string, send: typeof fetch): Promise<Post | undefined> {
  try {
    // No cookies: Hacker News never learns who is looking.
    const answer = await send(`${HN_ITEM}/${encodeURIComponent(id)}.json`, {
      credentials: 'omit',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(HN_WAIT),
    });
    if (!answer.ok) throw new Error(`Hacker News answered ${String(answer.status)}.`);
    const post = Post.safeParse(await answer.json());
    if (!post.success) throw post.error;
    return post.data;
  } catch (error) {
    logger.warn('Applications: the Hacker News post a job came from wasn’t read', error);
    return undefined;
  }
}

const wordsOf = (parts: readonly PostingPart[]) =>
  parts.flatMap(({ headings, lines }) => [...headings, ...lines]);

/** Who a posting names to reach, and the company's own site where it links to one. */
export interface PostingPeople {
  people: Found[];
  site?: Site;
}

export function postingPeople({
  postingFor,
  send = fetch,
  parse = partsHere,
}: {
  /** A posting's words from its employer's board, by the application's address (`jobReads`). */
  postingFor: (
    address: string,
  ) => Promise<{ company: string; parts: readonly PostingPart[] } | undefined>;
  send?: typeof fetch;
  /** A post's markup, read into parts here. */
  parse?: (pieces: readonly Markup[]) => PostingPart[];
}): (opened: Opened) => Promise<PostingPeople> {
  const postOn = readOnce((id: string) => hackerNewsPost(id, send));
  return async ({ record, job }) => {
    const listed = job === undefined ? [] : [job, ...job.alsoOn];
    const fromThread = listed.find(({ source }) => source === WHO_IS_HIRING.id);
    const [posting, post] = await Promise.all([
      record.address === undefined ? undefined : postingFor(record.address),
      fromThread === undefined ? undefined : postOn(fromThread.sourceId),
    ]);
    const written = post?.text === undefined ? [] : parse([{ markup: post.text }]);
    // Whoever posted it first: on a "Who is hiring?" post it's most often the one hiring.
    const people = [
      ...(post?.by === undefined ? [] : [posterOn(post.by)]),
      ...peopleIn([...wordsOf(written), ...wordsOf(posting?.parts ?? [])]),
    ].slice(0, MOST_FOUND);
    // The site the hooks read: as the posting on its board links to it, else as the post does.
    const site =
      (posting === undefined ? undefined : siteOf(posting.parts, posting.company)) ??
      (job === undefined ? undefined : siteOf(written, job.company));
    return site === undefined ? { people } : { people, site };
  };
}

/** What looking for people on a company's site gave, or why it gave nothing. */
export type SiteLook = { read: true; people: Found[] } | { read: false; refused: boolean };

/**
 * Looking for people on a company's site (`peopleOnSite`), at the person's press: the browser is
 * asked for the site first, before anything is awaited, as it asks only while it handles a press;
 * and only with a yes is it read. A site read is kept for the visit; one that fails is logged and
 * read again at the next press. A browser that can't ask (the press no longer its own, say) is a
 * read that failed.
 */
export function lookingOnSites({
  access,
  send = fetch,
}: {
  access: Pick<SiteAccess, 'requestDomain'>;
  send?: typeof fetch;
}): (site: Site) => Promise<SiteLook> {
  const reads = new Map<string, Promise<Found[]>>();
  return (site) =>
    access.requestDomain(site.domain).then(
      async (allowed): Promise<SiteLook> => {
        if (!allowed) return { read: false, refused: true };
        let reading = reads.get(site.domain);
        if (reading === undefined) {
          reading = peopleOnSite(site, send);
          reads.set(site.domain, reading);
        }
        try {
          return { read: true, people: await reading };
        } catch (error) {
          reads.delete(site.domain);
          logger.warn('Applications: a company’s site wasn’t read for people', error);
          return { read: false, refused: false };
        }
      },
      (error: unknown): SiteLook => {
        logger.warn('Applications: the browser couldn’t ask for a company’s site', error);
        return { read: false, refused: false };
      },
    );
}
