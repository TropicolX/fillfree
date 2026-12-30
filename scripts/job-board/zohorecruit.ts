import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ZOHO_RECRUITS } from '../../src/boards/job-systems';
import { inCharacters } from '../../src/feed/plain-words';
import { namedInList } from './company';
import { jobIn } from './job-page';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on Zoho Recruit: its careers page has all of them as data, in a field that isn't
 * shown, most with their postings as plain words. The others are cut short there, or have none, and
 * are whole on their own pages, as data in a script. The careers page also says whose the site is,
 * and whether it's in the edition for recruitment agencies.
 */

const Part = z.string().nullish().catch(undefined);
/** A job that's open: some are kept on show once they're filled. */
const Job = z.looseObject({
  id: z.string().regex(/^\d+$/),
  Posting_Title: z.string(),
  Publish: z.literal(true),
  Is_Locked: z.literal(false),
  City: Part,
  State: Part,
  Country: Part,
  Remote_Job: z.unknown().optional(),
  Date_Opened: z.unknown().optional(),
  Job_Description: Part,
});
/** Jobs that are open or not. */
const Jobs = z.array(z.unknown());

/** Data as it's written, or nothing where it's cut or isn't that. */
function dataIn(words: string): unknown {
  try {
    return JSON.parse(words);
  } catch {
    return undefined;
  }
}
/** What a page has in one of the fields it doesn't show. */
function fieldOf(page: string, id: 'jobs' | 'meta'): unknown {
  const [, words = ''] =
    new RegExp(`<input type="hidden" value="([^"]*)" id="${id}"`).exec(page) ?? [];
  return dataIn(inCharacters(words));
}

/** A job's own page has it in a script, as a list of one. */
const IN_A_SCRIPT = /\bvar jobs = JSON\.parse\('([^']*)'\)/;
/** A script's words, where some characters are written another way: "\x22" for a quote, "\/". */
const inScript = (words: string): string =>
  words.replace(/\\(?:x([\da-f]{2})|(.))/gi, (_, code?: string, itself?: string) =>
    code === undefined ? (itself ?? '') : String.fromCharCode(parseInt(code, 16)),
  );

const Whose = z.object({
  org_info: z.object({
    company_name: Part,
    hide_company_name: z.unknown().optional(),
    type: Part,
    website: Part,
  }),
});
/** Whose the site of a page is: an agency's or not, and what it's called, unless it hides that. */
function whoseIs(page: string): { isAgencys: boolean; company?: string | undefined } {
  const { org_info: whose } = Whose.safeParse(fieldOf(page, 'meta')).data ?? {};
  const name = whose?.hide_company_name === true ? undefined : whose?.company_name;
  return { isAgencys: whose?.type === 'staffing', company: namedInList({ name }) };
}

/** The website an employer's careers page says is its own. */
export const websiteOn = (page: string): string | undefined =>
  Whose.safeParse(fieldOf(page, 'meta')).data?.org_info.website ?? undefined;

/** Whether a list has all of a job's posting. */
const isWhole = ({ Job_Description: words }: z.infer<typeof Job>) =>
  words !== undefined && words !== null && !words.endsWith('...');

/** A job on its own page. */
function jobOn(page: string): unknown {
  const [, script = ''] = IN_A_SCRIPT.exec(page) ?? [];
  return Jobs.safeParse(dataIn(inScript(script))).data?.[0];
}

const on = (domain: string): ListingEach => ({
  domain,
  listAt: (host) => `https://${host}/careers`,
  listIs: 'page',
  whoseElse(data) {
    const page = String(data);
    if (page.includes('<title>Page does not exist</title>')) return 'gone';
    return whoseIs(page).isAgencys ? 'agency' : undefined;
  },
  readList(data) {
    const { company } = whoseIs(String(data));
    return Jobs.safeParse(fieldOf(String(data), 'jobs')).data?.flatMap((one): InList[] => {
      const job = Job.safeParse(one).data;
      if (job === undefined) return [];
      // With whose it is, as that's kept with the job.
      const said = createHash('sha256')
        .update(JSON.stringify([company, one]))
        .digest('base64url');
      const page = `jobs/Careers/${job.id}`;
      return [{ page, said, company, ...(isWhole(job) && { posting: job }) }];
    });
  },
  postingAt: (host, page) => `https://${host}/${page}`,
  postingIs: 'page',
  readPosting(data) {
    const job = Job.safeParse(typeof data === 'string' ? jobOn(data) : data).data;
    if (job === undefined) return undefined;
    const { City, State, Country } = job;
    const isRemote = job.Remote_Job === true;
    const read = jobIn({
      '@type': 'JobPosting',
      title: job.Posting_Title,
      description: job.Job_Description,
      datePosted: job.Date_Opened,
      jobLocation: {
        address: { addressLocality: City, addressRegion: State, addressCountry: Country },
      },
      ...(isRemote && {
        jobLocationType: 'TELECOMMUTE',
        applicantLocationRequirements: { '@type': 'Country', name: Country },
      }),
    });
    return read && { listed: read.listed };
  },
});

export const zohorecruit: readonly ListingEach[] = ZOHO_RECRUITS.map(on);
