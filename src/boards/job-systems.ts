import { z } from 'zod';
import { jobIn, markupOf } from '../page/posting/data-on-page';
import { APPLITRACK, jobAsked, postingAsked } from './applitrack';
import type { Markup } from './description';
import { ask, askPage, POSTING_WAIT } from './lookup';

/*
 * The systems on which many employers have a careers site of their own, under the system's domain.
 * Their jobs are on the job board as any careers site's are (`careers.ts`), and one's posting is
 * asked for as it's opened: from its page there, or from where that page has it.
 */

/** CareerPlug's own domain, and those it has for some kinds of employer: a site there is on both. */
const CAREERPLUG = 'careerplug.com';
export const CAREERPLUGS: readonly string[] = [
  'apscareerportal.com',
  CAREERPLUG,
  'careinhomesjobs.com',
  'otrecruit.com',
  'r365hire.com',
  'sfagentjobs.com',
  'vzwirelessjobs.com',
];

/** Zoho Recruit's domains, each of its own servers in another part of the world. */
export const ZOHO_RECRUITS: readonly string[] = [
  'zohorecruit.ca',
  'zohorecruit.com',
  'zohorecruit.com.au',
  'zohorecruit.eu',
  'zohorecruit.in',
  'zohorecruit.jp',
  'zohorecruit.sa',
];

/** How a system gives the posting of the job at a page. */
interface System {
  domains: readonly string[];
  /** Where it's asked for: the page itself where it doesn't say. */
  at?: (page: URL) => string;
  /** Its markup, asked for there, in pieces where the page has it under headings of its own. */
  read: (
    address: string,
    send: typeof fetch,
    page: URL,
  ) => Promise<string | readonly Markup[] | undefined>;
}

/** The pieces that say something. */
const saying = (pieces: readonly Markup[]) => pieces.filter(({ markup }) => markup.trim() !== '');

/** The part of a page that shows a job's posting. */
const partAt = (selector: string) => (page: Document) => [
  { markup: page.querySelector(selector)?.innerHTML ?? '' },
];
/**
 * A posting that a page has in parts, each after an element with its heading. The heading isn't
 * put among a part's own, which can be of any level and would take the next part under them.
 */
const partsUnder = (heading: string) => (page: Document) =>
  [...page.querySelectorAll(heading)].map((one) => ({
    markup: one.nextElementSibling?.outerHTML ?? '',
    under: [one.textContent.trim()],
  }));

/** On its page: as that shows it, where it has it whole there, or else in the page's data. */
const onPage =
  (shownOn?: (page: Document) => readonly Markup[]): System['read'] =>
  async (address, send) => {
    const answer = await askPage(address, send, POSTING_WAIT);
    if (answer === undefined) return undefined;
    const page = new DOMParser().parseFromString(answer, 'text/html');
    const shown = saying(shownOn?.(page) ?? []);
    if (shown.length > 0) return shown;
    const { description = '' } = jobIn(page) ?? {};
    return description.trim() === '' ? undefined : markupOf(description);
  };

const BambooHR = z.object({
  result: z.object({
    jobOpening: z.object({ jobOpeningStatus: z.literal('Open'), description: z.string() }),
  }),
});
const Gem = z.array(z.object({ absolute_url: z.string(), content: z.string() }));
const Zoho = z.object({ data: z.tuple([z.object({ Job_Description: z.string() })]) });

const SYSTEMS: readonly System[] = [
  {
    domains: [APPLITRACK],
    // A job's page there is empty until a script of its own has asked for the job.
    at: jobAsked,
    read: async (address, send) => {
      const page = await askPage(address, send, POSTING_WAIT);
      return page === undefined ? undefined : postingAsked(page);
    },
  },
  // JazzHR's pages have their data for some 90 days alone.
  { domains: ['applytojob.com'], read: onPage(partAt('#job-description')) },
  {
    domains: ['bamboohr.com'],
    at: ({ origin, pathname }) => `${origin}${pathname}/detail`,
    read: async (address, send) =>
      BambooHR.safeParse(await ask(address, send, POSTING_WAIT)).data?.result.jobOpening
        .description,
  },
  {
    domains: CAREERPLUGS,
    at: ({ hostname, pathname }) =>
      `https://${hostname.split('.').slice(0, -2).join('.')}.${CAREERPLUG}${pathname}`,
    read: onPage(partAt('.job-description-container')),
  },
  {
    domains: ['jobs.gem.com'],
    // All the employer's, each with its posting. Any page may read them.
    at: ({ pathname }) =>
      `https://api.gem.com/job_board/v0/${pathname.split('/')[1] ?? ''}/job_posts/`,
    read: async (address, send, page) =>
      Gem.safeParse(await ask(address, send, POSTING_WAIT)).data?.find(
        (job) => job.absolute_url === page.href,
      )?.content,
  },
  { domains: ['gupy.io'], read: onPage() },
  { domains: ['hire.trakstar.com'], read: onPage() },
  { domains: ['homerun.co'], read: onPage() },
  { domains: ['pinpointhq.com'], read: onPage() },
  // Its data doesn't tell the parts apart, and is there only where the job has a town.
  { domains: ['recruiting.paylocity.com'], read: onPage(partsUnder('.job-listing-header')) },
  { domains: ['softgarden.io'], read: onPage() },
  {
    domains: ZOHO_RECRUITS,
    // What Zoho gives an employer's own site to show there, which any page may read: a page of
    // theirs has it too, among a hundred times as much.
    at: ({ origin, pathname }) => {
      const [, , jobsPage = '', id = ''] = pathname.split('/');
      return `${origin}/recruit/v2/public/Job_Openings/${id}?pagename=${jobsPage}&source=CareerSite`;
    },
    read: async (address, send) =>
      Zoho.safeParse(await ask(address, send, POSTING_WAIT)).data?.data[0].Job_Description,
  },
];

/**
 * Asks for the posting of the job at a page: nothing to ask by where it's on none of these systems.
 * It comes to nothing where the job is closed there, or the page can't be had or says nothing.
 */
export function postingOnSystem(
  address: string,
): ((send: typeof fetch) => Promise<Markup[] | undefined>) | undefined {
  const page = new URL(address);
  const system = SYSTEMS.find(({ domains }) =>
    domains.some((domain) => page.hostname === domain || page.hostname.endsWith(`.${domain}`)),
  );
  if (system === undefined) return undefined;
  const at = system.at?.(page) ?? page.href;
  return async (send) => {
    const read = (await system.read(at, send, page)) ?? [];
    const pieces = saying(typeof read === 'string' ? [{ markup: read }] : read);
    return pieces.length === 0 ? undefined : pieces;
  };
}
