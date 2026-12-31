import { z } from 'zod';
import { inCharacters } from '../../src/feed/plain-words';
import { pointedAt } from '../../src/feed/pointed-at';
import { dataOnPage } from '../../src/boards/work-at-a-startup';
import type { BoardEmployer } from '../../src/job-board/job';
import { domainOf } from '../../src/research/site';
import { CAREERPLUGS, ZOHO_RECRUITS } from '../../src/boards/job-systems';
import { applitrack } from './applitrack';
import { companyRead } from './company';
import { dataOn } from './job-page';
import { webAddress } from './leads';
import { isCalled, isNamedFor } from './logo-whose';
import { paylocity } from './paylocity';
import { SYSTEMS, systemOf } from './systems';
import { companyPageAt } from './work-at-a-startup';
import { websiteOn } from './zohorecruit';

/*
 * Where an employer's logo is. Each board shows one on the employer's page there, or links to its
 * website, whose own icon is made to be read small.
 */

/** What an employer's page on its board has of it, as addresses. */
export interface Places {
  /** An icon it gave the board: a square, or cut to one from something wider. */
  icon?: string;
  /** Its logo, in whatever shape it is. */
  logo?: string;
  /** Its website. */
  site?: string;
}

/** Whose page it is. */
type On = Pick<BoardEmployer, 'board' | 'name' | 'eu' | 'company'>;

/** An employer's page to ask for, and how to read what comes. */
interface Page {
  address: string;
  /** Whose it is. */
  company: string;
  what: 'lead' | 'list';
  read: (came: unknown) => { [name in keyof Places]: unknown };
}

/** What a tag gives under a name. None of the patterns here look past where a tag could end. */
function givenBy(tag: string | undefined, name: string): string | undefined {
  const given = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(
    tag ?? '',
  );
  const [, double, single, bare] = given ?? [];
  const said = double ?? single ?? bare;
  return said === undefined ? undefined : inCharacters(said).trim();
}
/** The first of a page's tags that a pattern finds. */
const tagIn = (page: string, pattern: RegExp) => pattern.exec(page)?.[0];
/** A value that's written into a page as JSON, by its name there. */
function saidIn(page: string, name: string): string | undefined {
  const [, said] = new RegExp(`"${name}"\\s*:\\s*("(?:[^"\\\\\n]|\\\\.)*")`).exec(page) ?? [];
  return said === undefined ? undefined : (JSON.parse(said) as string);
}

/**
 * The boards' and the job systems' own domains, which their pages link to, and lead to once an
 * employer has left.
 */
const BOARDS = new Set([
  ...['greenhouse.io', 'greenhouse.com', 'lever.co', 'ashbyhq.com', 'workable.com', 'personio.de'],
  ...['personio.com', 'recruitee.com', 'tellent.com', 'teamtailor.com', 'jazzhr.com'],
  ...['softgarden.com', 'softgarden.de', 'gupy.com.br', 'zoho.com'],
  ...SYSTEMS.map(({ domain }) => domainOf(domain)?.domain ?? domain),
]);
/** Sites with a page for every company, beside the ones `pointedAt` knows. */
const PROFILES = new Set([
  ...['xing.com', 'kununu.com', 'tiktok.com', 'vimeo.com', 'youtu.be', 'medium.com', 'bsky.app'],
  ...['threads.net', 'threads.com', 'pinterest.com', 'linktr.ee', 't.me', 'whatsapp.com'],
]);
/**
 * The domain of an employer's website, where it can be one: not a board's, nor that of a site with a
 * page for every company, unless the employer is that company.
 */
export function domainFor(address: string, company: string): string | undefined {
  const { name = '', domain = '' } = domainOf(new URL(address).hostname) ?? {};
  const isAnyones = pointedAt(address)?.is !== 'site' || BOARDS.has(domain) || PROFILES.has(domain);
  return isAnyones && !isCalled(name, company) ? undefined : domain;
}

/**
 * The website an employer's page links to: the one by its name, or else, on a page with no links of
 * an employer's choosing but that, the only one there is.
 */
function linkedFrom(page: string, { company }: On, isOnlyTheirs: boolean): string | undefined {
  const sites = new Map<string, string>();
  for (const [link] of page.matchAll(/<a\s[^<>]*>/g)) {
    const address = givenBy(link, 'href') ?? '';
    const domain = URL.canParse(address) ? domainFor(address, company) : undefined;
    if (domain !== undefined && !sites.has(domain)) sites.set(domain, address);
  }
  const named = [...sites].find(([domain]) => isNamedFor(domainOf(domain)?.name ?? '', company));
  if (named !== undefined) return named[1];
  return isOnlyTheirs && sites.size === 1 ? [...sites.values()][0] : undefined;
}

const onGreenhouse = (page: unknown) => {
  // Its website and the picture, which can each be null.
  const [, given = ''] = /"logo":(\{"href":[^{}]*\})/.exec(String(page)) ?? [];
  return { site: saidIn(given, 'href'), logo: saidIn(given, 'url') };
};

const onLever = (on: On) => (came: unknown) => {
  const page = String(came);
  const [, image] = /<a\s[^<>]*main-header-logo[^<>]*>\s*(<img\s[^<>]*>)/.exec(page) ?? [];
  return { site: linkedFrom(page, on, true), logo: givenBy(image, 'src') };
};

const onAshby = (page: unknown) => ({
  icon: saidIn(String(page), 'logoSquareImageUrl'),
  logo: saidIn(String(page), 'logoWordmarkImageUrl'),
  site: saidIn(String(page), 'publicWebsite'),
});

const Account = z.object({ logo: z.unknown().optional(), url: z.unknown().optional() });
const onWorkable = (data: unknown) => {
  const { logo, url } = Account.safeParse(data).data ?? {};
  return { logo, site: url };
};

const onPersonio = (on: On) => (came: unknown) => {
  const page = String(came);
  const [, image] = /<a\s[^<>]*logo-wrapper[^<>]*>\s*(<img\s[^<>]*>)/.exec(page) ?? [];
  return { site: linkedFrom(page, on, true), logo: givenBy(image, 'src') };
};

const onRecruitee = (on: On) => (came: unknown) => {
  const page = String(came);
  const icon = givenBy(tagIn(page, /<link\s[^<>]*shortcut icon[^<>]*>/), 'href');
  return {
    // The page asks for one as small as a browser's tab is.
    icon: icon?.replace('/w_100/', '/w_256/'),
    logo: givenBy(tagIn(page, /<img\s[^<>]*navigation-section-logo[^<>]*>/), 'src'),
    site: linkedFrom(page, on, false),
  };
};

const onTeamtailor = (on: On) => (came: unknown) => {
  const page = String(came);
  return {
    icon: givenBy(tagIn(page, /<link\s[^<>]*apple-touch-icon[^<>]*>/), 'href'),
    logo: givenBy(tagIn(page, /<img\s[^<>]*logotype[^<>]*>/), 'src'),
    // The company's other careers sites can be among its links.
    site: linkedFrom(page, on, true),
  };
};

const Company = z.object({ result: z.object({ logoUrl: z.unknown() }) });
const onBambooHR = (data: unknown) => ({ logo: Company.safeParse(data).data?.result.logoUrl });

const onJazzHR = (came: unknown) => {
  const page = String(came);
  return {
    site: givenBy(tagIn(page, /<a\s[^<>]*btn-icon-right[^<>]*>/), 'href'),
    // JazzHR's own logo is there too, from its own host.
    logo: givenBy(tagIn(page, /<img\s[^<>]*\/resumator\/[^<>]*>/), 'src'),
  };
};

const onGem = (came: unknown) => {
  const logo = givenBy(tagIn(String(came), /<meta\s[^<>]*"og:image"[^<>]*>/), 'content');
  // Where an employer hasn't given one, it's Gem's own.
  return { logo: logo?.startsWith('https://gem.com/') === true ? undefined : logo };
};

const Startup = z.object({
  props: z.object({
    company: z.object({ logoUrl: z.unknown().optional(), url: z.unknown().optional() }),
  }),
});
const onWorkAtAStartup = (came: unknown) => {
  const { logoUrl, url } = Startup.safeParse(dataOnPage(String(came))).data?.props.company ?? {};
  return { logo: logoUrl, site: url };
};

const onCareerPlug = (came: unknown) => {
  const page = String(came);
  // It's in an element of its own, by a link to the jobs.
  const [, image] =
    /<\w+\s[^<>]*brand-logo[^<>]*>\s*(?:<a\s[^<>]*>\s*)?(<img\s[^<>]*>)/.exec(page) ?? [];
  return { logo: givenBy(image, 'src'), site: whoseJob(page).site };
};

const onZohoRecruit = (page: unknown) => ({ site: websiteOn(String(page)) });

const onGupy = (came: unknown) => {
  const page = String(came);
  return { logo: saidIn(page, 'urlLogo'), site: saidIn(page, 'urlSite') };
};

const onPaylocity = (came: unknown) => {
  const page = String(came);
  return { logo: saidIn(page, 'LogoUrl'), site: saidIn(page, 'LogoHref') };
};

/** The website is its owner's: a site several districts have between them is one's of them. */
const onAppliTrack =
  ({ company }: On) =>
  (came: unknown) => {
    const about = applitrack.readAbout(came);
    if (about === undefined || about === 'gone') return {};
    return { site: companyRead(about.company ?? '') === company ? about.website : undefined };
  };

/** What a job's page says of whose it is, in its data for search engines. */
function whoseJob(page: unknown): { logo?: string | undefined; site?: string | undefined } {
  const data = dataOn(String(page)).join('\n');
  const [whose = ''] = /"hiringOrganization"\s*:\s*\{[^{}]*/.exec(data) ?? [];
  // Some say its careers site on the system as one of them, and its own as the other.
  const site = ['sameAs', 'url']
    .map((name) => webAddress(saidIn(whose, name)))
    .find((one) => one !== undefined && systemOf(new URL(one).hostname) === undefined);
  return { logo: saidIn(whose, 'logo'), site };
}
/** The systems where that has an employer's logo, and more often than not its website. */
const BY_JOB = ['hire.trakstar.com', 'homerun.co', 'pinpointhq.com', 'softgarden.io'];
/** The job systems whose employers' own pages there say it, or their jobs'. */
export const SAID_ON = [...CAREERPLUGS, ...ZOHO_RECRUITS, 'gupy.io', ...BY_JOB];

/**
 * The page that has an employer's logo or its website, on the boards that have one. `job` is one that
 * it has, by its name on the board.
 */
export function pageOf(on: On, job?: string): Page | undefined {
  const { board, name, eu, company } = on;
  const its = encodeURIComponent(name);
  const page = (address: string, read: Page['read']): Page => ({
    address,
    company,
    read,
    // One that leads to the employer's own site is asked for there by that site's rules.
    what: 'lead',
  });
  const list = (address: string, read: Page['read']): Page => ({
    address,
    company,
    read,
    what: 'list',
  });
  const inEu = eu === true ? '.eu' : '';
  switch (board) {
    case 'greenhouse':
      return page(`https://job-boards${inEu}.greenhouse.io/${its}`, onGreenhouse);
    case 'lever':
      return page(`https://jobs${inEu}.lever.co/${its}`, onLever(on));
    case 'ashby':
      return page(`https://jobs.ashbyhq.com/${its}`, onAshby);
    case 'workable':
      return list(`https://apply.workable.com/api/v1/accounts/${its}?full=true`, onWorkable);
    case 'personio':
      return page(`https://${name}.jobs.personio.de/`, onPersonio(on));
    case 'recruitee':
      return page(`https://${name}.recruitee.com/`, onRecruitee(on));
    case 'teamtailor':
      return page(`https://${name}.teamtailor.com/`, onTeamtailor(on));
    case 'careers': {
      const system = systemOf(name)?.domain ?? '';
      if (system === 'bamboohr.com') {
        return list(`https://${name}/careers/company-info`, onBambooHR);
      }
      if (system === 'jobs.gem.com') return page(`https://${name}`, onGem);
      if (system === 'applytojob.com') return page(`https://${name}/apply`, onJazzHR);
      if (CAREERPLUGS.includes(system)) return page(`https://${name}/account`, onCareerPlug);
      if (ZOHO_RECRUITS.includes(system)) return page(`https://${name}/careers`, onZohoRecruit);
      if (system === 'gupy.io') return page(`https://${name}/`, onGupy);
      if (system === paylocity.domain) return page(paylocity.listAt(name, 1), onPaylocity);
      if (system === applitrack.domain) return page(applitrack.aboutAt(name), onAppliTrack(on));
      const isByJob = BY_JOB.includes(system) && job !== undefined;
      return isByJob ? page(`https://${name}/${job}`, whoseJob) : undefined;
    }
    case 'work-at-a-startup':
      return page(companyPageAt(name), onWorkAtAStartup);
    case 'himalayas':
    case 'new-grad':
    case 'startup-jobs':
      return undefined;
  }
}

/**
 * What an employer's page has of it, from what came when it was asked for, and from where. One that
 * leads to another site has its jobs there, and that's its website. One that leads to the board's
 * own has left it.
 */
export function placesOn(page: Page, came: unknown, from = page.address): Places {
  const { address, company, read } = page;
  const [asked, { hostname }] = [new URL(address).hostname, new URL(from)];
  if (hostname !== asked && BOARDS.has(hostname.replace(/^www\./, ''))) return {};
  const hasLed = domainOf(hostname)?.domain !== domainOf(asked)?.domain;
  const found = hasLed ? { site: from } : read(came);
  /** A picture's address, which can be by where the page is. */
  const picture = (said: unknown) =>
    typeof said === 'string' && said !== '' && URL.canParse(said, address)
      ? webAddress(new URL(said, address).href)
      : undefined;
  const [icon, logo, site] = [picture(found.icon), picture(found.logo), webAddress(found.site)];
  return {
    ...(icon !== undefined && { icon }),
    ...(logo !== undefined && { logo }),
    ...(site !== undefined && domainFor(site, company) !== undefined && { site }),
  };
}

/** What the addresses on a page are by: where it is, unless it says another. */
function baseOf(page: string, address: string): URL {
  const base = givenBy(tagIn(page, /<base\s[^<>]*>/i), 'href') ?? '';
  return URL.canParse(base, address) ? new URL(base, address) : new URL(address);
}

/** The icons a page names that are looked at: its best, and as many again for one that's broken. */
const MOST_NAMED = 3;
/** Where a site's icon is by custom, whether or not its page names one. */
const BY_CUSTOM = ['/apple-touch-icon.png', '/favicon.ico'];

/**
 * A website's own icons, by its front page: the one made for a phone's home screen first, one drawn
 * in lines, which is as good at any size, and then the largest.
 */
export function iconsOn(page: string, address: string): string[] {
  const from = baseOf(page, address);
  const named = [...page.matchAll(/<link\s[^<>]*>/gi)].flatMap(([tag]) => {
    const rel = givenBy(tag, 'rel')?.toLowerCase() ?? '';
    const href = givenBy(tag, 'href') ?? '';
    if (!rel.includes('icon') || rel.includes('mask') || href === '') return [];
    if (!URL.canParse(href, from)) return [];
    const icon = new URL(href, from).href;
    // An .ico has several.
    const sizes = [...(givenBy(tag, 'sizes') ?? '').matchAll(/(\d+)x\d+/gi)];
    const size = Math.max(0, ...sizes.map(([, across]) => Number(across)));
    const isLines = givenBy(tag, 'type')?.includes('svg') === true || /\.svg(?:$|\?)/.test(icon);
    const rank = rel.includes('apple') ? 10_000 : isLines ? 9000 : 0;
    return webAddress(icon) === undefined ? [] : [{ icon, rank: rank + size }];
  });
  const best = named.sort((a, b) => b.rank - a.rank).map(({ icon }) => icon);
  const byCustom = BY_CUSTOM.map((path) => new URL(path, address).href);
  return [...new Set([...best.slice(0, MOST_NAMED), ...byCustom])];
}

/** Where a picture's address is, before its page has been scrolled to it and after. */
const SOURCES = ['data-src', 'data-lazy-src', 'src'];
/** What's said of a picture that's a logo, and not of a "catalogo", a "logout" or a "Logopädie". */
const LOGO = /(?<!cata|(?<![a-z])(?:ana|dia))logo(?!ut|p(?:ae|ä|e)d)/i;
/** What's said of a picture that's a link to the company's page elsewhere, or a choice of country. */
const ELSEWHERE =
  /(?<![a-z])(?:facebook|instagram|linkedin|twitter|youtube|whatsapp|tiktok|xing|kununu|flags?)(?![a-z])/i;

/**
 * The logo at the top of a website's page: the first picture that's said to be one, by its address,
 * its words or its style. Those further down are of whoever else the page speaks of. The site's own
 * name says nothing of a picture: it can have any of these words in it, as "logoworks.example" has.
 */
export function logoOn(page: string, address: string): string | undefined {
  const { name = '' } = domainOf(new URL(address).hostname) ?? {};
  const its = new RegExp(`(?<![a-z0-9])${name}(?![a-z0-9])`, 'gi');
  const pictures = page.matchAll(/<img\s[^<>]*>/gi).map(([tag]) => tag);
  const tag = pictures.find((one) => {
    const said = one.replaceAll(its, '');
    return LOGO.test(said) && !ELSEWHERE.test(said);
  });
  const said = SOURCES.map((name) => givenBy(tag, name) ?? '');
  const from = baseOf(page, address);
  const src = said.find((one) => one !== '' && URL.canParse(one, from));
  return src === undefined ? undefined : webAddress(new URL(src, from).href);
}
