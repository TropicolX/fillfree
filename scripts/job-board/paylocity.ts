import { z } from 'zod';
import { countryCodeOf } from '../../src/bank/standing';
import type { Markup } from '../../src/boards/description';
import { line, postingOf } from '../../src/boards/listed';
import { plainWords } from '../../src/feed/plain-words';
import { factsOf, momentOf } from '../../src/jobs/facts';
import { cleaned } from './company';
import { jobOnPage } from './job-page';
import { webAddress } from './leads';
import type { InList, ListingEach } from './systems';

/*
 * An employer's jobs on Paylocity: its page there has a list of them all, with where each one is,
 * and each has a page with its posting. A group's list has its companies' jobs, which can be on a
 * list of their company's as well.
 */

const HOST = 'recruiting.paylocity.com';
/** What a list goes by in addresses there, which is no name. */
const ID = /(?:^|\/)([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?=\/|$)/i;
/** A job's page, by its number. Whatever comes after that is left to say whose list it's on. */
const JOB = /^recruiting\/jobs\/Details\/(\d+)\//;

const Part = z.string().nullish().catch(undefined);
const Job = z.object({
  JobId: z.number().int(),
  JobTitle: z.string().trim().min(1),
  /** What the employer calls the place: an office's name, or all there is of where it is. */
  LocationName: Part,
  ShouldDisplayLocation: z.unknown().optional(),
  JobLocation: z.object({ City: Part, State: Part, Country: Part }).nullish().catch(undefined),
  PublishedDate: z.unknown().optional(),
  IsRemote: z.unknown().optional(),
  IsInternal: z.unknown().optional(),
});
type Job = z.infer<typeof Job>;
const List = z.object({
  ModuleTitle: z.string().catch(''),
  LogoHref: Part,
  Jobs: z.array(z.unknown()),
});

/** What the page with a list is drawn from. */
const DATA = /\bpageData\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/;
function listOn(page: unknown) {
  const [, data = ''] = DATA.exec(String(page)) ?? [];
  try {
    return List.safeParse(JSON.parse(data)).data;
  } catch {
    return undefined;
  }
}
/** What a page has where its list or its job isn't there any more. */
const GONE = '<div class="badjob"';

/** What an employer adds to its name for its list: "Kelpline Job Openings". */
const ITS_LIST = /\s+(?:(?:career|employment|job) (?:openings|opportunities)|jobs)$/i;
/** What a list is called that's named for nobody, or that nobody is to use. */
const NOBODYS =
  /^(?:do not use\b.*|(?:(?:all|company|current|open|our) )*(?:careers|default|jobs?|(?:(?:career|employment|job) )?(?:openings|opportunities)|positions))$/i;
/** The employer a list is named for. */
function namedFor(title: string): string | undefined {
  // What it says after a dash is about the list, if anything: "Kelpline - Job Openings".
  const [first = ''] = title.trim().split(/\s+[-–—|]\s+/);
  return NOBODYS.test(first) ? undefined : cleaned(first)?.replace(ITS_LIST, '');
}

function placeOf({ LocationName, ShouldDisplayLocation, JobLocation }: Job): string {
  if (ShouldDisplayLocation === false) return '';
  const town = line(JobLocation?.City).trim();
  return town === '' ? line(LocationName).trim() : line(town, JobLocation?.State);
}

/** A job as its list has it. */
function listed(job: Job): NonNullable<InList['listed']> {
  const country = countryCodeOf(line(job.JobLocation?.Country));
  return {
    title: job.JobTitle,
    place: placeOf(job),
    ...(country !== undefined && { countries: [country] }),
    ...factsOf({
      postedAt: momentOf(job.PublishedDate),
      workplace: job.IsRemote === true ? 'remote' : undefined,
    }),
  };
}

/** The parts of a posting on its page, each under a heading that Paylocity gives it. */
const PART =
  /<div class="job-listing-header">([^<]*)<\/div>([\s\S]*?)(?=<div class="(?:job-listing-header|preview-bottom-apply-btn)">|$)/g;
const partsOn = (page: string): Markup[] =>
  [...page.matchAll(PART)].map(([, heading = '', markup = '']) => ({
    markup,
    under: [heading],
  }));

/** The way to a job on its page: its list, or its group's and then its company's own. */
const WAY = /<a href="[^"]*\/jobs\/All\/[^"]*" class="breadcrumb-link"[^>]*>([^<]*)<\/a>/g;
/** The company in a group that a job is with. */
function companyIn(page: string): string | undefined {
  const [, name] = [...page.matchAll(WAY)].map(([, said = '']) => plainWords(said));
  return name === undefined ? undefined : namedFor(name);
}

export const paylocity: ListingEach = {
  domain: HOST,
  isOneHost: true,
  nameIn: (path) => ID.exec(path)?.[1]?.toLowerCase(),
  listAt: (site) => `https://${HOST}/recruiting/jobs/All/${site.slice(HOST.length + 1)}`,
  listIs: 'page',
  readList: (page, site = '') =>
    listOn(page)?.Jobs.flatMap((one): InList[] => {
      const job = Job.safeParse(one).data;
      if (job === undefined || job.IsInternal === true) return [];
      const its = listed(job);
      return [
        {
          page: `recruiting/jobs/Details/${String(job.JobId)}/${site.slice(HOST.length + 1)}`,
          said: JSON.stringify([its.title, its.place, its.workplace]),
          listed: its,
        },
      ];
    }),
  listsFirst: true,
  jobOn: (page) => `${HOST}/${JOB.exec(page)?.[1] ?? page}`,
  companyOn: (page) => namedFor(listOn(page)?.ModuleTitle ?? ''),
  websiteOn: (page) => webAddress(listOn(page)?.LogoHref),
  whoseElse(page) {
    const list = listOn(page);
    const isNobodys = list !== undefined && namedFor(list.ModuleTitle) === undefined;
    return isNobodys || String(page).includes(GONE) ? 'gone' : undefined;
  },
  // All of them are asked for at the pace of one host, and there are thousands.
  leftFor: 20 * 60 * 60 * 1000,
  postingAt: (_, page) => `https://${HOST}/${page}`,
  postingIs: 'page',
  readPosting(data, one) {
    const page = String(data);
    if (one?.listed === undefined || page.includes(GONE)) return undefined;
    // It's in the page's data as well, where the job has a town: that has its pay.
    const pay = jobOnPage(page)?.listed.pay;
    return {
      listed: { ...one.listed, ...factsOf({ pay }), ...postingOf(partsOn(page)) },
      company: companyIn(page),
    };
  },
};
