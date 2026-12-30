import { z } from 'zod';
import { jobIn, markupOf } from '../page/posting/data-on-page';
import type { Markup } from './description';
import { ask, askPage } from './lookup';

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

/**
 * How long a posting is waited for, in milliseconds. Each employer's site is one the browser may
 * never have been to, and only finding it can take seconds of these.
 */
const POSTING_WAIT = 15_000;

/** How a system gives the posting of the job at a page. */
interface System {
  domains: readonly string[];
  /** Where it's asked for: the page itself where it doesn't say. */
  at?: (page: URL) => string;
  /** Its markup, asked for there. */
  read: (address: string, send: typeof fetch, page: URL) => Promise<string | undefined>;
}

/** On its page: in the part that shows it, where that has it whole, or else in the page's data. */
const onPage =
  (part?: string): System['read'] =>
  async (address, send) => {
    const answer = await askPage(address, send, POSTING_WAIT);
    if (answer === undefined) return undefined;
    const page = new DOMParser().parseFromString(answer, 'text/html');
    const shown = part === undefined ? undefined : page.querySelector(part)?.innerHTML;
    if (shown !== undefined && shown.trim() !== '') return shown;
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
  // JazzHR's pages have their data for some 90 days alone.
  { domains: ['applytojob.com'], read: onPage('#job-description') },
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
    read: onPage('.job-description-container'),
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
    const markup = (await system.read(at, send, page))?.trim() ?? '';
    return markup === '' ? undefined : [{ markup }];
  };
}
