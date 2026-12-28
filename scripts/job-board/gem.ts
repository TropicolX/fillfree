import { z } from 'zod';
import { line, MarkupPart, placesOf, postingOf } from '../../src/boards/listed';
import { factsOf, momentOf, workplaceOf } from '../../src/jobs/facts';
import { namedInTitle } from './company';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on Gem, all in one list with their postings. The list doesn't say what the
 * employer is called, and the title of its page there mostly does.
 */

const HOST = 'jobs.gem.com';
/** A job's page there, by its employer's name and its own. */
const PAGE = /^https:\/\/jobs\.gem\.com\/([\w-]+\/[\w-]+)$/;

const Part = z.string().nullish().catch(undefined);
const Place = z.object({ name: Part }).nullish().catch(undefined);
const Job = z.object({
  title: z.string().trim().min(1),
  location: Place,
  /** Every place it's at, the one above first. */
  offices: z
    .array(z.object({ location: Place }))
    .nullish()
    .catch(undefined),
  location_type: z.unknown().optional(),
  first_published_at: z.unknown().optional(),
  content: MarkupPart,
});
const InItsList = z.object({ absolute_url: z.string(), updated_at: z.string() });

/**
 * What each posting says of those a new customer's board comes with, for a finance chief, a data
 * scientist and four more.
 */
const SAMPLE = 'DEMO JOB POST';

/** Gem's word for a job that's done where the employer is. */
const IN_OFFICE = 'in_office';

/** The name an employer has in its page's address: "northwind-com". */
const nameIn = (site: string) => encodeURIComponent(site.slice(HOST.length + 1));

export const gem: ListingEach = {
  domain: HOST,
  isOneHost: true,
  // Gem's own boards for tests and shows, those its customers try it on, and one that says no name.
  nobodys: /^(careers|oats-testing)$|sandbox|^gem-|-gem(-|$)|-((gem)?ats(-\d+)?|buffer\d*)$/,
  listAt: (site) => `https://api.gem.com/job_board/v0/${nameIn(site)}/job_posts/`,
  readList: (data) =>
    z
      .array(z.unknown())
      .safeParse(data)
      .data?.flatMap((posting): InList[] => {
        const job = InItsList.safeParse(posting).data;
        const [, page] = PAGE.exec(job?.absolute_url ?? '') ?? [];
        return job && page !== undefined ? [{ page, said: job.updated_at, posting }] : [];
      }),
  readPosting(data) {
    const job = Job.safeParse(data).data;
    if (job === undefined || job.content?.includes(SAMPLE) === true) return undefined;
    const place = line(job.location?.name);
    const listed = {
      title: job.title,
      place,
      ...placesOf(
        place,
        (job.offices ?? []).map(({ location }) => line(location?.name)),
      ),
      ...factsOf({
        postedAt: momentOf(job.first_published_at),
        workplace: job.location_type === IN_OFFICE ? 'onsite' : workplaceOf(job.location_type),
      }),
      ...postingOf([{ markup: job.content ?? '' }]),
    };
    return { listed };
  },
  nameAt: (site) => `https://${site}`,
  nameIs: 'page',
  readName: (data) => (typeof data === 'string' ? namedInTitle(data) : undefined),
};
