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
