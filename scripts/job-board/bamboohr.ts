import { z } from 'zod';
import { countryCodeOf } from '../../src/bank/standing';
import { namesState } from '../../src/bank/states';
import { line, MarkupPart, postingOf } from '../../src/boards/listed';
import { factsOf, momentOf, type Workplace } from '../../src/jobs/facts';
import { namedInList } from './company';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on BambooHR, as its careers page there asks for them: a list of them all, and
 * then each one's posting by itself.
 */

const Part = z.string().nullish().catch(undefined);
/** Where the employer says a job is. */
const Office = z.object({ city: Part, state: Part, addressCountry: Part }).nullish();
/** Where it says a remote one can be done from. */
const From = z.object({ city: Part, state: Part, province: Part, country: Part }).nullish();
const Job = z.object({
  jobOpeningName: z.string().trim().min(1),
  location: Office.catch(undefined),
  atsLocation: From.catch(undefined),
  locationType: z.unknown().optional(),
});
type Job = z.infer<typeof Job>;
const InItsList = Job.extend({ id: z.string().regex(/^\d+$/) });
const List = z.object({ result: z.array(z.unknown()) });
const Posting = z.object({
  result: z.object({
    jobOpening: Job.extend({
      jobOpeningStatus: z.literal('Open'),
      description: MarkupPart,
      datePosted: z.unknown().optional(),
    }),
  }),
});
const Company = z.object({ result: z.object({ name: z.string() }) });

const WORKPLACES: Readonly<Record<string, Workplace>> = { 0: 'onsite', 1: 'remote', 2: 'hybrid' };

/** Where a job is, in one place or the other, as its employer fills in only one of them. */
function partsOf({ location, atsLocation: from }: Job) {
  const { city, state, addressCountry: country } = location ?? {};
  if (line(city, state, country) !== '') return { city, state, country };
  return { city: from?.city, state: from?.state ?? from?.province, country: from?.country };
}

/**
 * A place by its town and country. Its state is said only where a town is told from others by it,
 * as in the US, or where there's no town: many have the town again there, or a mark alone.
 */
function placeOf(job: Job): string {
  const { city, state, country } = partsOf(job);
  const [town, region] = [line(city).trim(), line(state).trim()];
  return line(town, town === '' || namesState(region) ? region : '', line(country).trim());
}

export const bamboohr: ListingEach = {
  domain: 'bamboohr.com',
  listAt: (host) => `https://${host}/careers/list`,
  readList: (data) =>
    List.safeParse(data).data?.result.flatMap((one): InList[] => {
      const job = InItsList.safeParse(one).data;
      if (job === undefined) return [];
      const said = [job.jobOpeningName, placeOf(job), String(job.locationType)].join('\n');
      return [{ page: `careers/${job.id}`, said }];
    }),
  postingAt: (host, page) => `https://${host}/${page}/detail`,
  postingIs: 'list',
  readPosting(data) {
    const job = Posting.safeParse(data).data?.result.jobOpening;
    if (job === undefined) return undefined;
    const { country } = partsOf(job);
    const code = countryCodeOf(line(country));
    const listed = {
      title: job.jobOpeningName,
      place: placeOf(job),
      ...(code !== undefined && { countries: [code] }),
      ...factsOf({
        postedAt: momentOf(job.datePosted),
        workplace: WORKPLACES[String(job.locationType)],
      }),
      ...postingOf([{ markup: job.description ?? '' }]),
    };
    return { listed };
  },
  aboutAt: (host) => `https://${host}/careers/company-info`,
  aboutIs: 'list',
  readAbout: (data) => ({ company: namedInList(Company.safeParse(data).data?.result) }),
};
