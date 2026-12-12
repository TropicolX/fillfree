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
  'hacker-news': 'Hacker News',
  'hn-who-is-hiring': 'Hacker News',
  'remote-ok': 'Remote OK',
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
