import { z } from 'zod';
import { COUNTRY_CODES, countryCodeOf } from '../../src/bank/standing';
import { namesState, statesNamed } from '../../src/bank/states';
import { everyCode, line, placesOf, postingOf } from '../../src/boards/listed';
import {
  dataOnPage,
  takesGraduates,
  workAtAStartupPage,
  workAtAStartupPosting,
} from '../../src/boards/work-at-a-startup';
import { factsOf, payOf, type Pay } from '../../src/jobs/facts';
import { webAddress } from './leads';
import type { InList, ListingEach } from './systems';

/*
 * Work at a Startup, where each of Y Combinator's companies has a page with all of its jobs, and
 * each job a page of its own. It has no list of them all, and each company's page names three
 * others, so they're found from page to page, beginning with those on its front page.
 */

const HOST = 'www.workatastartup.com';

/** A company that a page names beside its own: by its name there, or by its page's address. */
const Named = z.union([
  z.object({ slug: z.string().min(1) }).transform(({ slug }) => slug),
  z.object({ companySlug: z.string().min(1) }).transform(({ companySlug }) => companySlug),
  z
    .object({ path: z.templateLiteral(['/companies/', z.string().min(1)]) })
    .transform(({ path }) => path.slice('/companies/'.length)),
]);
/** Where they are: its front page has a hundred of them, and those of the newest jobs. */
const Names = z.object({
  props: z.object({
    hiringCompanies: z.array(z.unknown()).catch([]),
    otherCompanies: z.array(z.unknown()).catch([]),
    jobs: z.array(z.unknown()).catch([]),
  }),
});

/** A job as its company's page has it: what else it says there is on the job's own. */
const Listed = z.object({
  id: z.number().transform(String),
  minExperience: z.string().catch(''),
});
const CompanyPage = z.object({
  props: z.object({
    company: z.object({
      name: z.string().trim().min(1),
      jobs: z.array(z.unknown()),
      url: z.unknown().optional(),
    }),
  }),
});
const companyOn = (data: unknown) =>
  CompanyPage.safeParse(dataOnPage(String(data))).data?.props.company;
const JobPage = z.object({
  props: z.object({
    job: z.object({
      title: z.string().trim().min(1),
      location: z.string().catch(''),
      salaryRange: z.string().catch(''),
    }),
    company: z.object({ name: z.string().trim().min(1) }),
  }),
});

/** A place as a page there writes it. */
interface Place {
  words: string;
  /** Its town, with its state where it's said with one, or what else it's told from the others by. */
  town: string;
  /** Its country's code, where that's sure. */
  code?: string;
  /** Whether it's a whole country. */
  isCountry?: true;
}

const NAMES = new Intl.DisplayNames('en', { type: 'region' });
/** The countries that a town is said with its state in: "Reno, NV, US". */
const WITH_STATES = ['US', 'CA'];
const CODE = /^[A-Z]{2}$/;
/** Whether a code before a country's is a region's there, as "MH, IN". Not all are: "SF, CA". */
const isRegionOf = (country: string, code: string): boolean =>
  CODE.test(code) &&
  (country !== 'CA' || statesNamed(code).some((state) => state.country === country));

/** A town and its state's code, which "Nevada" has as well: there's a Portland in two of them. */
const townIn = (town: string, region = '', country?: string): string => {
  const its = statesNamed(region).filter((state) => (country ?? state.country) === state.country);
  return [town, ...its.map(({ code }) => code)].join();
};

/**
 * A place by its parts: a town, its region and its country's code ("Pune, MH, IN"), or the last of
 * them alone. Of two, the last can be a state's code instead: "Erie, PA" isn't in Panama.
 */
function placeFrom(said: string): Place {
  const parts = said.split(', ');
  const [town = '', region] = parts;
  const code = parts.at(-1) ?? '';
  const isSure = parts.length !== 2 || isRegionOf(code, town) || !namesState(code);
  if (!COUNTRY_CODES.includes(code) || !isSure) {
    const named = namesState(said) ? undefined : countryCodeOf(said);
    const isCountry = named !== undefined && { code: named, isCountry: true as const };
    return { words: said, town: townIn(town, region), ...isCountry };
  }
  const country = NAMES.of(code) ?? code;
  // A region's code alone says little to anyone from elsewhere, as "MH, IN": the country does.
  const isCountry = region === undefined || (CODE.test(town) && !WITH_STATES.includes(code));
  if (isCountry) return { words: country, town: country, code, isCountry };
  if (!WITH_STATES.includes(code)) return { words: line(town, country), town, code };
  return { words: said, town: townIn(town, region, code), code };
}

/** Some places, each once: a town is often there twice, with its region's code and with its name. */
const placesFrom = (said: readonly string[]): Place[] =>
  [
    ...Map.groupBy(said.map(placeFrom), ({ town, code = '' }) => `${town}|${code}`).values(),
  ].flatMap(([first]) => first ?? []);
/** The codes of the countries that are there whole, or of those with a town there. */
const codesOf = (places: readonly Place[], whole: boolean): ReadonlySet<string | undefined> =>
  new Set(places.flatMap(({ code, isCountry = false }) => (isCountry === whole ? [code] : [])));

/** The most places a remote job names: past it, only the countries they're in. */
const MOST_NAMED = 3;
/** Where a remote job can be done from, in words. */
function remoteFrom(places: readonly Place[]): string {
  if (places.length === 0) return 'Remote';
  const names = places.map(({ words, code }) =>
    places.length > MOST_NAMED && code !== undefined ? (NAMES.of(code) ?? words) : words,
  );
  const between = names.some((name) => name.includes(',')) ? '; ' : ', ';
  return `Remote (${[...new Set(names)].join(between)})`;
}

/** What a place that isn't an office says: "Remote", "Remote (US; Pune, MH, IN)". */
const REMOTE = /^Remote(?: \((.+)\))?$/;

/** Where a job is, by its page's words for that: "Reno, NV, US / Remote (US; CA)". */
function whereFrom(location: string) {
  const parts = location.split(' / ');
  const remote = parts.filter((part) => REMOTE.test(part));
  const named = placesFrom(remote.flatMap((part) => REMOTE.exec(part)?.[1]?.split('; ') ?? []));
  const whole = codesOf(named, true);
  // A town in a country that's there whole adds nothing to where someone can be.
  const from = named.filter(({ code, isCountry }) => isCountry === true || !whole.has(code));
  const each = placesFrom(parts.filter((part) => !REMOTE.test(part)));
  const withTowns = codesOf(each, false);
  // "US / Remote (US)" has no office, and the "IN" of "IN / Pune, MH, IN" isn't another one.
  const offices = each.filter(
    ({ code, isCountry }) => isCountry !== true || !(whole.has(code) || withTowns.has(code)),
  );
  const places = [
    ...offices.map(({ words }) => words),
    ...(remote.length > 0 ? [remoteFrom(from)] : []),
  ];
  const place = places[0] ?? '';
  const countries = everyCode([...offices, ...from].map(({ code }) => code));
  return {
    where: { place, ...placesOf(place, places), ...(countries !== undefined && { countries }) },
    isRemote: remote.length > 0 && offices.length === 0,
  };
}

const CURRENCIES: Readonly<Record<string, string>> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₹': 'INR',
};
const PERIODS: Readonly<Record<string, Pay['per']>> = {
  hourly: 'hour',
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
};
/** Pay as a page there writes it: "$90K - $120K", "€3K - €7K EUR / monthly", "$25 / hourly". */
const PAY = /^(\D)([\d.]+)([KM]?)(?: - \D([\d.]+)([KM]?))?(?: ([A-Z]{3}))?(?: \/ ([a-z]+))?$/;
const TIMES: Readonly<Record<string, number>> = { K: 1000, M: 1_000_000 };
/** The least there is in a year's pay, in most currencies: less, with no span said, is a month's. */
const A_YEARS = 15_000;

/** A job's pay: nothing where it doesn't say the span of time it's for, and may not be a year's. */
function payFrom(said: string): Pay | undefined {
  const [, sign = '', least, unit = '', most = least, its = unit, code, span] =
    PAY.exec(said) ?? [];
  const amount = (number: string | undefined, times: string) =>
    Math.round(Number(number) * (TIMES[times] ?? 1));
  const [min, max] = [amount(least, unit), amount(most, its)];
  const currency = code ?? CURRENCIES[sign];
  const isAYears = min >= (currency === 'INR' ? 10 : 1) * A_YEARS;
  return payOf({
    currency,
    min,
    max,
    per: span === undefined ? isAYears && 'year' : PERIODS[span],
  });
}

/** A company's page, by its name in the page's address. */
export const companyPageAt = (name: string): string =>
  `https://${HOST}/companies/${encodeURIComponent(name)}`;

export const workAtAStartup: ListingEach = {
  domain: HOST,
  isOneHost: true,
  board: 'work-at-a-startup',
  names: {
    from: `https://${HOST}/`,
    sitesIn(data) {
      const page = Names.safeParse(dataOnPage(String(data))).data?.props;
      if (page === undefined) return [];
      return [...page.hiringCompanies, ...page.otherCompanies, ...page.jobs].flatMap((one) => {
        const name = Named.safeParse(one).data;
        return name === undefined ? [] : [`${HOST}/${name}`];
      });
    },
  },
  // It's one site, and once a day for each of its companies is some 1,500 pages.
  leftFor: 20 * 60 * 60 * 1000,
  listAt: (site) => companyPageAt(site.slice(HOST.length + 1)),
  listIs: 'page',
  readList(data) {
    const its = companyOn(data);
    return its?.jobs.flatMap((job): InList[] => {
      const { id, minExperience = '' } = Listed.safeParse(job).data ?? {};
      if (id === undefined) return [];
      // With what's made of it, so one whose posting was read before anything was is read again.
      const said = `${JSON.stringify(job)}${takesGraduates(minExperience) ? ' for no years' : ''}`;
      return [{ page: id, said, company: its.name }];
    });
  },
  websiteOn: (data) => webAddress(companyOn(data)?.url),
  postingAt: (_, page) => workAtAStartupPage(page),
  postingIs: 'page',
  readPosting(data) {
    const drawnFrom = dataOnPage(String(data));
    const page = JobPage.safeParse(drawnFrom).data?.props;
    const posting = workAtAStartupPosting(drawnFrom);
    if (page === undefined || posting === undefined) return undefined;
    const { title, location, salaryRange } = page.job;
    const { where, isRemote } = whereFrom(location);
    const pay = payFrom(salaryRange);
    const facts = factsOf({ pay, ...(isRemote && { workplace: 'remote' }) });
    return {
      listed: { title, ...where, ...facts, ...postingOf(posting) },
      company: page.company.name,
    };
  },
};
