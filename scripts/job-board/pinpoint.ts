import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Markup } from '../../src/boards/description';
import { line, MarkupPart, postingOf } from '../../src/boards/listed';
import { plainWords } from '../../src/feed/plain-words';
import { factsOf, payOf, workplaceOf } from '../../src/jobs/facts';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on Pinpoint, all in one list with their postings. An employer can keep a job
 * from being found, and its list hasn't those.
 */

/** A job's page: "/en/postings/", or "/postings/", and its own name there. */
const PAGE = /^\/((?:[a-z]{2}(?:-[a-zA-Z]{2,4})?\/)?postings\/[\w-]+)$/;

const Part = z.string().nullish().catch(undefined);
const Job = z.object({
  title: z.string().trim().min(1),
  location: z.object({ name: Part, city: Part, province: Part }).nullish().catch(undefined),
  workplace_type: z.unknown().optional(),
  compensation_visible: z.unknown().optional(),
  compensation_currency: z.unknown().optional(),
  compensation_minimum: z.unknown().optional(),
  compensation_maximum: z.unknown().optional(),
  compensation_frequency: z.unknown().optional(),
  description: MarkupPart,
  key_responsibilities_header: Part,
  key_responsibilities: MarkupPart,
  skills_knowledge_expertise_header: Part,
  skills_knowledge_expertise: MarkupPart,
  benefits_header: Part,
  benefits: MarkupPart,
});
type Job = z.infer<typeof Job>;
const InItsList = z.object({ path: z.string().regex(PAGE) });

/**
 * Where a job is: its town and region, as an office's own name can be a street's. One that's done
 * from anywhere is filed under some office, so there it's what the employer calls the place.
 */
function placeOf({ location }: Job): string {
  const [name, city, province] = [location?.name, location?.city, location?.province].map((part) =>
    line(part).trim(),
  );
  const isAnywhere = city === '' || /\bremote\b/i.test(line(name, city));
  return isAnywhere ? line(name) : line(city, province === city ? '' : province);
}

/** One of a posting's parts, under its heading. */
const under = (heading: string | null | undefined, markup: string | null | undefined): Markup => {
  const title = line(heading).trim().replace(/:$/, '');
  return { markup: markup ?? '', ...(title !== '' && { under: [title] }) };
};

export const pinpoint: ListingEach = {
  domain: 'pinpointhq.com',
  listAt: (host) => `https://${host}/postings.json`,
  readList: (data) =>
    z
      .object({ data: z.array(z.unknown()) })
      .safeParse(data)
      .data?.data.flatMap((posting): InList[] => {
        const [, page] = PAGE.exec(InItsList.safeParse(posting).data?.path ?? '') ?? [];
        if (page === undefined) return [];
        // It doesn't say when a posting was changed.
        const said = createHash('sha256').update(JSON.stringify(posting)).digest('base64url');
        return [{ page, said, posting }];
      }),
  readPosting(data) {
    const job = Job.safeParse(data).data;
    if (job === undefined) return undefined;
    const pay = payOf({
      currency: job.compensation_currency,
      min: job.compensation_minimum,
      max: job.compensation_maximum,
      per: job.compensation_frequency,
    });
    const listed = {
      title: job.title,
      place: placeOf(job),
      ...factsOf({
        workplace: workplaceOf(job.workplace_type),
        pay: job.compensation_visible === true ? pay : undefined,
      }),
      ...postingOf([
        { markup: job.description ?? '' },
        under(job.key_responsibilities_header, job.key_responsibilities),
        under(job.skills_knowledge_expertise_header, job.skills_knowledge_expertise),
        under(job.benefits_header, job.benefits),
      ]),
    };
    return { listed };
  },
  aboutAt: (host) => `https://${host}/`,
  aboutIs: 'page',
  // "Jobs at Northwind Freight | Northwind Freight Careers"
  readAbout(page) {
    const [, name = ''] = /<title>\s*Jobs at ([^<]*?) \| /.exec(String(page)) ?? [];
    return { company: plainWords(name) || undefined };
  },
};
