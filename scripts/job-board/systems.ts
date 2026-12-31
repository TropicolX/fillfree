import type { Listed } from '../../src/boards/listed';
import type { Asked } from './ask';
import { applitrack } from './applitrack';
import { bamboohr } from './bamboohr';
import { bySitemap } from './by-sitemap';
import { careerplug } from './careerplug';
import { gem } from './gem';
import { bare } from './hosts';
import { jazzhr } from './jazzhr';
import { paylocity } from './paylocity';
import { pinpoint } from './pinpoint';
import { workAtAStartup } from './work-at-a-startup';
import { zohorecruit } from './zohorecruit';

/*
 * The systems employers keep their jobs on that aren't boards the extension reads for itself
 * (`src/boards/lookup.ts`): each employer has a careers site there. The files have their jobs as
 * they have those on any careers site, by where each one's page is.
 *
 * A site goes by its host, "northwind.bamboohr.com", or, on a system that has all of them on one,
 * by that and the employer's name in its addresses: "jobs.gem.com/northwind".
 */

/** A job as an employer's list has it. */
export interface InList {
  /** Where its page is on its site's host: "careers/65". */
  page: string;
  /** What the list says of it. Its posting is read again once that's something else. */
  said: string;
  /** Its posting, where the list has it. */
  posting?: unknown;
  /** The job as the list has it, where that's enough to show it by (`listsFirst`). */
  listed?: Posted['listed'];
  /** What its employer is called there, where the list says and its posting may not. */
  company?: string | undefined;
}

/** A job as its posting has it, and what its employer is called there, where it says. */
export interface Posted {
  listed: Omit<Listed, 'job'>;
  company?: string | undefined;
}

/** What an address on a system gives: data as a list is, a page or another file. */
type Gives = Extract<Asked, 'list' | 'page' | 'file'>;

interface Any {
  /** The domain its employers' hosts are on, or the host all of them are on. */
  domain: string;
  isOneHost?: true;
  /** An employer's name in where a page is on that, if it's not what that starts with. */
  nameIn?: (path: string) => string | undefined;
  /** The names in its addresses that are no employer's: customers' trials of it, say. */
  nobodys?: RegExp;
  /** The list of its employers' sites it keeps for search engines, and the site an address there says. */
  itsSites?: { at: string; siteIn: (address: string) => string | undefined };
  /** A job from its posting, and from its list: nothing where it isn't open, or can't be read. */
  readPosting: (data: unknown, one?: InList) => Posted | undefined;
}

/** How a job's posting is asked for, by its employer's site and its page there. */
interface Postings {
  postingAt: (site: string, page: string) => string;
  postingIs: Gives;
}

/** Where a job is. */
type Place = Pick<Listed, 'place' | 'countries'>;

/** What a system says of an employer itself, apart from its jobs. */
export interface About {
  /** What it's called: its postings can say that too. */
  company?: string | undefined;
  /** Its own website. */
  website?: string;
  /** Where it is, and so its jobs, on a system whose postings don't say. */
  at?: Place;
  /** As much of that as goes for the other companies whose jobs it lists: the state, say. */
  around?: Place;
}

/** Where a system says that. */
export interface Telling {
  aboutAt: (site: string) => string;
  aboutIs: Gives;
  /**
   * That, or that the employer has left, whatever its list still has. Undefined for a page that says
   * neither, as while the site is offline.
   */
  readAbout: (data: unknown) => About | 'gone' | undefined;
  /** Whether its jobs aren't to be shown without that. Then it's read again as postings are. */
  needsAbout?: true;
}

/** A system where each employer has a list of its own jobs, by its site: with their postings or not. */
export interface ListingEach extends Any, Partial<Postings>, Partial<Telling> {
  /** Where an employer's list is: the first page of it, and those after, where it has `aPage`. */
  listAt: (site: string, page: number) => string;
  /** What that gives, where it isn't data. */
  listIs?: Gives;
  /** How many jobs each page of a list has, where it's in pages. */
  aPage?: number;
  /** The jobs in the list of a site's employer: nothing where it's in a shape that isn't known. */
  readList: (data: unknown, site?: string, now?: number) => InList[] | undefined;
  /**
   * Whether its lists say enough to show their jobs by. Then every site's list is read before any
   * posting is, so that thousands of them needn't wait for each other's.
   */
  listsFirst?: true;
  /** What a job goes by whichever list it's on, by its page, where one can be on two sites'. */
  jobOn?: (page: string) => string;
  /** What the employer is called, where its list says. */
  companyOn?: (data: unknown) => string | undefined;
  /** The employer's own website, where its list's page has that. */
  websiteOn?: (data: unknown) => string | undefined;
  /** What it says where it's no employer's: that the site is gone, or is a recruitment agency's. */
  whoseElse?: (data: unknown) => 'gone' | 'agency' | undefined;
  /** How long a site with jobs is left before it's read again, where that's not as others are. */
  leftFor?: number;
  /** The board its jobs are shown on, where a site there isn't its employer's own careers site. */
  board?: 'work-at-a-startup';
  /**
   * What names more of its sites on each of their lists, and on the page that all of them are found
   * from, where it has one: then the crawls aren't asked for them.
   */
  names?: { from?: string; sitesIn: (data: unknown) => string[] };
}

/** One that lists every employer's jobs together, in a few files. */
export interface ListingAll extends Any, Postings {
  lists: readonly string[];
  /** The jobs in one of those, by their employers' sites: nothing where it isn't such a file. */
  readLists: (file: string) => Map<string, InList[]> | undefined;
}

export type System = ListingEach | ListingAll;
export const listsAll = (system: System): system is ListingAll => 'lists' in system;

export const SYSTEMS: readonly System[] = [
  applitrack,
  bamboohr,
  ...bySitemap,
  ...careerplug,
  gem,
  jazzhr,
  paylocity,
  pinpoint,
  workAtAStartup,
  ...zohorecruit,
];

/** The system whose employers are all on one host, and the name of one in where a page is there. */
export function sharedAt(
  host: string,
  path: string,
): { system: System; name: string | undefined } | undefined {
  const system = SYSTEMS.find(
    ({ domain, isOneHost }) => isOneHost === true && bare(domain) === bare(host),
  );
  if (system === undefined) return undefined;
  return { system, name: system.nameIn ? system.nameIn(path) : path.split('/')[0] };
}

/** The site a job is on, by its host and its page there: an employer's own on a host of many. */
export function siteOf(host: string, page: string): string {
  const shared = sharedAt(host, page);
  return shared === undefined ? host : `${host}/${shared.name ?? ''}`;
}

/** What an employer goes by in its site's address: "northwind" in both of those. */
export function nameOn(site: string): string {
  const [host = '', folder] = site.split('/');
  return (folder ?? host.split('.')[0] ?? '').replace(/-com$/, '');
}

/** The system a site is on. */
export const systemOf = (site: string): System | undefined =>
  SYSTEMS.find(({ domain, isOneHost }) =>
    isOneHost === true ? site.startsWith(`${domain}/`) : site.endsWith(`.${domain}`),
  );
