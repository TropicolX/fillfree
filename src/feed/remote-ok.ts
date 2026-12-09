import { z } from 'zod';
import { ask } from '../boards/lookup';
import { EVERY_20_MINUTES, listingOf, type Source } from './source';

/**
 * Remote OK's public API, as measured on 2026-12-01: a list whose first entry is its terms, then
 * its jobs. Each links to its own listing on Remote OK (`url`, and `apply_url` the same).
 */
const Answer = z.array(z.unknown());
const Posting = z.object({
  id: z.union([z.string(), z.number()]),
  position: z.string(),
  company: z.string().nullish(),
  location: z.string().nullish(),
  url: z.string(),
});

/**
 * Remote OK as a source of the feed, an aggregator. Its terms ask for a link back to each job's
 * own listing on Remote OK, followed, with Remote OK named as the source, and its logo never
 * shown; they set no pace, so it's fetched at the feed's. Its
 * links are its own listings: the employer's page is found from there, never applied through it.
 */
export const REMOTE_OK: Source = {
  id: 'remote-ok',
  key: 'remote-ok',
  terms: {
    name: 'Remote OK',
    linksBack: true,
    fetchEvery: EVERY_20_MINUTES,
    key: 'none',
    links: 'listing',
  },
  async jobs(send = fetch) {
    const entries = Answer.safeParse(await ask('https://remoteok.com/api', send)).data ?? [];
    return entries.flatMap((entry) => {
      // The first entry is its terms, and anything else that isn't a job is passed over.
      const posting = Posting.safeParse(entry).data;
      if (posting === undefined) return [];
      const listing = listingOf({
        source: 'remote-ok',
        sourceId: String(posting.id),
        title: posting.position,
        company: posting.company ?? '',
        place: posting.location ?? '',
        listing: posting.url,
      });
      return listing === undefined ? [] : [listing];
    });
  },
};
