import { CAREERS } from '../boards/careers';
import { SAVED_FROM_PAGE } from '../jobs/job';

/*
 * Each source's name as the feed shows it beside a job, by the source's own `id`: its terms'
 * name, as the sources that ask for a link back ask to be named.
 */
const NAMES: Readonly<Record<string, string>> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workable: 'Workable',
  recruitee: 'Recruitee',
  teamtailor: 'Teamtailor',
  personio: 'Personio',
  'hacker-news': 'Hacker News',
  'hn-who-is-hiring': 'Hacker News',
  'remote-ok': 'Remote OK',
  himalayas: 'Himalayas',
  'new-grad': 'New Grad list',
  'startup-jobs': 'Startup Jobs',
  'work-at-a-startup': 'Work at a Startup',
  [CAREERS]: 'Employers’ own sites',
};

/** A source's name to show, or its `id` for one fillfree no longer reads. */
export const sourceName = (id: string): string => NAMES[id] ?? id;

/** A site's name from its address, without its "www.": "careers.example.com". */
function siteOf(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./u, '');
  } catch {
    return address;
  }
}

/**
 * Where a listing was found, as the Jobs page names it: its source's name, or for a job saved from
 * the page it was on, that page's site, as each saved job's source is a site of its own.
 */
export const listedName = ({ source, listing }: { source: string; listing: string }): string =>
  source === SAVED_FROM_PAGE ? siteOf(listing) : sourceName(source);

/**
 * A board's name where, beside a job, it would read as something said of the job: "Remote OK"
 * reads as a promise that working remotely is fine, and "Himalayas" as where the job is. Its own
 * name still comes first, as its terms ask it to be named.
 */
const SAID_AS: Readonly<Record<string, string>> = {
  'remote-ok': 'Remote OK (job board)',
  himalayas: 'Himalayas (job board)',
  'new-grad': 'the New Grad list',
};

/**
 * Where a listing was found, as a job says it ("See it on …", the row's link):
 * `listedName`, with what the board is where its name alone could be taken for something else.
 * One on its employer's own site is on that site. The search's "Found on" keeps `listedName`, as
 * its pill already says what the names are, and has one for all of those sites.
 */
export const foundOnName = (listed: { source: string; listing: string }): string =>
  listed.source === CAREERS
    ? siteOf(listed.listing)
    : (SAID_AS[listed.source] ?? listedName(listed));
