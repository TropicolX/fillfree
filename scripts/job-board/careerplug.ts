import { createHash } from 'node:crypto';
import { z } from 'zod';
import { CAREERPLUGS } from '../../src/boards/job-systems';
import { namedInList } from './company';
import { dataOn, jobIn } from './job-page';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on CareerPlug: its careers page has them as data for search engines, thirty to a
 * page, each with its posting. The same sites are on a few domains, for some kinds of employer.
 *
 * A franchise's brand can have a page of its franchisees' jobs, which has no such data. They're on the
 * franchisees' own.
 */

/** How many jobs a page has. */
const A_PAGE = 30;

/** What every site's pages have, with jobs or without. */
const IS_SITE = /<body class="[^"]*\bmicrosite\b/;

/** The data that's a list of jobs. */
const IS_LIST = '"itemListElement"';

const Part = z.string().optional().catch(undefined);
const Address = z.looseObject({ addressLocality: Part, addressRegion: Part, postalCode: Part });
const Listed = z.object({ itemListElement: z.array(z.object({ item: z.unknown().optional() })) });
const InItsList = z.object({ identifier: z.object({ value: z.string().regex(/^\d+$/) }) });
const Job = z.looseObject({
  title: z.string(),
  description: z.string(),
  hiringOrganization: z.looseObject({ name: z.string() }),
  jobLocation: z.looseObject({ address: Address }).optional().catch(undefined),
  /** Its own name for where a remote job's done from. Search engines know the plural. */
  applicationLocationRequirement: z.unknown().optional(),
});
type Job = z.infer<typeof Job>;

/** A script's data, or nothing where it's broken. */
function dataIn(script: string): unknown {
  try {
    return JSON.parse(script);
  } catch {
    return undefined;
  }
}

/** What an employer's template has in the place of something said elsewhere: "{{ job.name }}". */
const LEFT_BLANK = /\{\{ *((?:account|job)\.[\w.]+) *\}\}/g;

/** A job's words, with what its template left blank. */
function filledIn({ title, description, hiringOrganization, jobLocation }: Job): string {
  const { addressLocality, addressRegion, postalCode } = jobLocation?.address ?? {};
  const said = new Map([
    ['account.name', hiringOrganization.name],
    ['job.name', title],
    ['job.location.city', addressLocality],
    ['job.location.state', addressRegion],
    ['job.location.zip', postalCode],
  ]);
  return description.replace(LEFT_BLANK, (_, name: string) => said.get(name) ?? '');
}

/**
 * The domain whose employers are one company's agents. Elsewhere what follows a name says which of a
 * brand's places it is, by a street or a number, and there it says whose agent: "Alex Rivera - Kelp &
 * Line Agent".
 */
const AGENTS = 'sfagentjobs.com';

/** The domains that have a list of their pages, with their employers' first (`own-lists.ts`). */
const LISTED = ['apscareerportal.com', 'careerplug.com', 'otrecruit.com', 'r365hire.com'];
/** An employer's page there: "https://app.careerplug.com/https://kelpline.careerplug.org/accounts/7". */
const ITS_PAGE = /\/https?:\/\/([^/]+)\/accounts\/\d+$/;
/** Accounts that CareerPlug tries things on, by a part of their names: "test-7", "kelp-testing". */
const A_TRIAL = /(?:^|-)test/i;
/** The site an address there says, but a trial's. One of the domains has another ending there. */
function siteIn(address: string): string | undefined {
  const [, host] = ITS_PAGE.exec(address) ?? [];
  if (host === undefined || A_TRIAL.test(host)) return undefined;
  return host.replace(/\.careerplug\.org$/, '.careerplug.com');
}

const on = (domain: string): ListingEach => ({
  domain,
  ...(LISTED.includes(domain) && {
    itsSites: {
      at: `https://s3.amazonaws.com/careerplug-sitemaps/${domain.replace('.', '_')}/sitemap.xml.gz`,
      siteIn,
    },
  }),
  listAt: (host, page) =>
    page === 1 ? `https://${host}/account` : `https://${host}/jobs?page=${String(page)}`,
  listIs: 'page',
  aPage: A_PAGE,
  readList(data) {
    const page = String(data);
    if (!IS_SITE.test(page)) return undefined;
    const lists = dataOn(page).filter((script) => script.includes(IS_LIST));
    const read = lists.map((script) => Listed.safeParse(dataIn(script)).data?.itemListElement);
    // One that's broken isn't one with no jobs.
    if (read.includes(undefined)) return undefined;
    return read.flatMap((items = []) =>
      items.flatMap(({ item }): InList[] => {
        const id = InItsList.safeParse(item).data?.identifier.value;
        if (id === undefined) return [];
        // It doesn't say when a posting was changed.
        const said = createHash('sha256').update(JSON.stringify(item)).digest('base64url');
        return [{ page: `jobs/${id}`, said, posting: item }];
      }),
    );
  },
  readPosting(data) {
    const said = Job.safeParse(data).data;
    if (said === undefined) return undefined;
    const job = jobIn({
      ...said,
      description: filledIn(said),
      applicantLocationRequirements: said.applicationLocationRequirement,
    });
    if (job === undefined) return undefined;
    const company =
      domain === AGENTS ? job.company || undefined : namedInList({ name: job.company });
    return { listed: job.listed, company };
  },
});

export const careerplug: readonly ListingEach[] = CAREERPLUGS.map(on);
