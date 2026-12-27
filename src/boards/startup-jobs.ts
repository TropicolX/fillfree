import { z } from 'zod';
import { countryCodeOf } from '../bank/standing';
import { factsOf, momentOf, payOf, PER, workplaceOf, type Pay } from '../jobs/facts';
import type { Markup } from './description';
import { line, MarkupPart, postingOf, type Listed } from './listed';
import { allIn, readXml, saidIn } from './xml';

/*
 * Startup Jobs, a board of many employers' jobs, most of them startups. A person's own tools may
 * show its jobs, each with a link back by the address it gives for it: from a public feed of its
 * newest, or from an API that takes a free key of their own. Its postings end with a line that says
 * where they're from, which stays in them wherever they're shown.
 */

/** Its own front page, which its terms ask for a link to. */
export const STARTUP_JOBS = 'https://startup.jobs/';
const API = 'https://api.startup.jobs/v1/jobs';

/** The most jobs its API gives at once. */
const A_PAGE = 50;

/** Its newest jobs in engineering, for anyone to read. */
export const STARTUP_JOBS_FEED = `${STARTUP_JOBS}feeds/jobs?role=engineering`;

/** A job there, and whose it is: by the name its employer goes by there, and what it's called. */
export interface OnStartupJobs {
  employer: { name: string; company: string };
  /** Its own name is the rest of its address there, as it was given: `startupJobsPage` is all of it. */
  listed: Listed;
}

/** A job's page there, by its name: the address it was given with, which its terms ask for. */
export const startupJobsPage = (job: string): string => `${STARTUP_JOBS}${job}`;

/** The number at the end of a job's name there, before what its links say of who made them. */
const NUMBERED = /^[^/?#]*?(\d+)(?:\?[^#]*)?$/;

/** What a job is told apart by there, as its feed and its API write its address differently. */
export const startupJobsId = (job: string): string | undefined => NUMBERED.exec(job)?.[1];

/** A job's name there, from its address: none for an address anywhere else. */
function nameIn(address: string): string | undefined {
  const name = address.startsWith(STARTUP_JOBS) ? address.slice(STARTUP_JOBS.length) : '';
  return NUMBERED.test(name) ? name : undefined;
}

/**
 * Where to ask for a page of its jobs in engineering, the newest first: a country's by its code, or
 * every country's, and the page after another by that one's `next`.
 */
export function startupJobsAt(country?: string, next?: number): string {
  const asked = new URLSearchParams({ role: 'engineering', limit: String(A_PAGE) });
  if (country !== undefined) asked.set('country', country);
  if (next !== undefined) asked.set('starting_after', String(next));
  return `${API}?${asked.toString()}`;
}

/** The line each of its postings ends with, which its terms ask to be kept with the rest. */
export const SIGNED = 'Originally posted on startup.jobs';

/** What it writes for a currency beside its amounts, where that isn't the currency's own code. */
const CURRENCIES: Readonly<Record<string, string>> = {
  $: 'USD',
  'CAD $': 'CAD',
  'AUD $': 'AUD',
  NZ$: 'NZD',
  S$: 'SGD',
  R$: 'BRL',
  MEX$: 'MXN',
  '€': 'EUR',
  '£': 'GBP',
  zł: 'PLN',
  Kč: 'CZK',
  R: 'ZAR',
  '₹': 'INR',
  '₱': 'PHP',
  '₪': 'ILS',
  'د.إ': 'AED',
};
/** The countries that write their own currency as one other does. */
const YEN: Readonly<Record<string, string>> = { JP: 'JPY', CN: 'CNY' };

const SPAN = new RegExp(`^(.+?)(?: – (.+))? per (${PER.join('|')})$`);
/** An amount as any country writes it: "65,870", "65.870", "65 870" or "65'870", and cents. */
const AMOUNT = /\d{1,3}(?:[.,'’\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/;

function amountIn(words: string): { value: number; currency: string } | undefined {
  const [said] = AMOUNT.exec(words) ?? [];
  if (said === undefined) return undefined;
  const [, whole = said, cents = '0'] = /^(.*)[.,](\d{1,2})$/.exec(said) ?? [];
  const value = Number(`${whole.replace(/\D/g, '')}.${cents}`);
  return { value, currency: words.replace(said, '').trim() };
}

/** Pay as it writes it: "$100,000 – $120,000 per year", "€3.888 per month". */
export function startupJobsPay(words: string, country?: string): Pay | undefined {
  const [, from = '', to, per] = SPAN.exec(words) ?? [];
  const least = amountIn(from);
  const most = to === undefined ? least : amountIn(to);
  if (least === undefined || most?.currency !== least.currency) return undefined;
  const { currency } = least;
  return payOf({
    currency: currency === '¥' ? YEN[country ?? ''] : (CURRENCIES[currency] ?? currency),
    min: least.value,
    max: most.value,
    per,
  });
}

const OneJob = z.object({
  title: z.string().min(1),
  url: z.string(),
  published_at: z.unknown(),
  workplace_type: z.unknown(),
  location: z
    .object({
      city: z.string().nullish(),
      state: z.string().nullish(),
      country: z.string().nullish(),
      country_code: z.string().nullish(),
    })
    .nullish()
    .catch(undefined),
  salary: z.string().nullish().catch(undefined),
  company: z.object({ name: z.string().min(1), slug: z.string().min(1) }),
  description_html: MarkupPart,
});

const Page = z.object({
  data: z.array(z.unknown()),
  has_more: z.boolean(),
  next_cursor: z.number().nullish(),
});

/** A job as its API gives it: none for one in another shape, or with no address there. */
function jobFrom(one: unknown): OnStartupJobs | undefined {
  const { data } = OneJob.safeParse(one);
  const name = data && nameIn(data.url);
  if (data === undefined || name === undefined) return undefined;
  const { city, state, country, country_code: code } = data.location ?? {};
  // As its own pages have it: a state only in the US, and nowhere said twice, as Singapore would be.
  const place = line(...new Set([city, code === 'US' ? state : undefined, country]));
  return {
    employer: { name: data.company.slug, company: data.company.name },
    listed: {
      job: name,
      title: data.title,
      place,
      ...(code != null && { countries: [code] }),
      ...factsOf({
        postedAt: momentOf(data.published_at),
        workplace: workplaceOf(data.workplace_type),
        pay: startupJobsPay(data.salary ?? '', code ?? undefined),
      }),
      ...postingOf([{ markup: data.description_html ?? '' }]),
    },
  };
}

/** A page of its API's answer: its jobs, and what the next is asked for by, where there's one. */
export interface StartupJobsPage {
  jobs: OnStartupJobs[];
  next?: number;
}

/** The jobs in its API's answer at `startupJobsAt`: nothing where that's in another shape. */
export function readStartupJobs(answer: unknown): StartupJobsPage | undefined {
  const page = Page.safeParse(answer).data;
  const jobs = page?.data.flatMap((one) => jobFrom(one) ?? []);
  if (page === undefined || jobs === undefined) return undefined;
  if (jobs.length === 0 && page.data.length > 0) return undefined;
  const next = page.has_more ? page.next_cursor : undefined;
  return { jobs, ...(next != null && { next }) };
}

/** The job in its API's answer for one. */
const readStartupJob = (answer: unknown): OnStartupJobs | undefined =>
  jobFrom(z.object({ data: z.unknown() }).safeParse(answer).data?.data);

/** How long one job has to come. */
const ONE_WAIT = 10_000;

/** Asks for one job's posting, by its number there and with a key: the status is 0 for no answer. */
export async function askStartupJob(
  id: string,
  key: string,
  send: typeof fetch,
): Promise<{ status: number; posting?: readonly Markup[] | undefined }> {
  try {
    const answer = await send(`${API}/${id}`, {
      credentials: 'omit',
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(ONE_WAIT),
    });
    const { ok, status } = answer;
    return {
      status,
      posting: ok ? readStartupJob(await answer.json())?.listed.posting : undefined,
    };
  } catch {
    return { status: 0 };
  }
}

/** Asks for one job with a key, to see whether it's taken: the status, 0 for no answer. */
export async function tryStartupJobsKey(key: string, send: typeof fetch): Promise<number> {
  try {
    const answer = await send(`${API}?limit=1`, {
      credentials: 'omit',
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(ONE_WAIT),
    });
    return answer.status;
  } catch {
    return 0;
  }
}

/** A company's name as addresses there have it: "kelpline-ports". */
const slugOf = (company: string) =>
  company
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * Where a job in the feed is, how it's worked and its pay, from the line its words end with there:
 * "Remote, Ystad, Sweden · €40.000 per year". Nothing for a line that names no country.
 */
function endOf(words: string): Pick<Listed, 'place' | 'countries' | 'workplace' | 'pay'> {
  const [where = '', salary = ''] = (/\n(.+)$/.exec(words)?.[1] ?? '').split(' · ');
  const [, remote, place = ''] = /^(?:(Remote)(?:, |$))?(.*)$/.exec(where) ?? [];
  const country = countryCodeOf(place.split(', ').at(-1) ?? '');
  const pay = startupJobsPay(salary, country);
  return {
    place: country === undefined ? '' : place,
    ...(country !== undefined && { countries: [country] }),
    ...(remote !== undefined && { workplace: 'remote' }),
    ...(pay !== undefined && { pay }),
  };
}

/**
 * The jobs in its feed, none with its posting: nothing where it's in another shape. A title there
 * ends with whose job it is: "Dock Scheduler at Kelpline Ports".
 */
export function readStartupJobsFeed(file: unknown): OnStartupJobs[] | undefined {
  const channel = typeof file === 'string' ? allIn(readXml(file), 'channel')[0] : undefined;
  if (channel === undefined) return undefined;
  const items = allIn(channel, 'item');
  const jobs = items.flatMap((item) => {
    const job = nameIn(saidIn(item, 'link'));
    const [, title, company] = /^(.+) at (.+)$/.exec(saidIn(item, 'title')) ?? [];
    if (job === undefined || title === undefined || company === undefined) return [];
    const listed: Listed = {
      job,
      title,
      ...endOf(saidIn(item, 'description')),
      ...factsOf({ postedAt: momentOf(saidIn(item, 'pubDate')) }),
    };
    return [{ employer: { name: slugOf(company), company }, listed }];
  });
  return jobs.length === 0 && items.length > 0 ? undefined : jobs;
}
