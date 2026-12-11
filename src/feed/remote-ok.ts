import { z } from 'zod';
import { ask } from '../boards/lookup';
import { factsOf, payOf, secondsOf } from '../jobs/facts';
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
  /** The job's posting, as markup. */
  description: z.string().nullish().catch(undefined),
  epoch: z.unknown().optional(),
  salary_min: z.unknown().optional(),
  salary_max: z.unknown().optional(),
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
        // Every job on it is remote, and its pay is in US dollars a year; none listed is 0.
        ...factsOf({
          postedAt: secondsOf(posting.epoch),
          workplace: 'remote',
          pay: payOf({
            currency: 'USD',
            min: posting.salary_min,
            max: posting.salary_max,
            per: 'year',
          }),
        }),
      });
      const words = posting.description ?? '';
      return listing === undefined
        ? []
        : [{ ...listing, ...(words.trim() !== '' && { posting: [{ markup: words }] }) }];
    });
  },
};
