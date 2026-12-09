import { seen } from '../snapshot/shown';

/**
 * Where one site draws a list of its own under a text box, with no roles and no ARIA to find it
 * by. The names are the site's own, the only handle it gives, each measured on the real page.
 */
interface Known {
  /** The site's hostnames. */
  hosts: readonly string[];
  /** The text box. */
  box: string;
  /** A result of its list, within what holds the box. */
  result: string;
  /** What the site shows in place of results when it finds none. */
  none: string;
  /** What it shows while its lookup is still out. */
  busy: string;
  /** How long its lookup may take to answer, in milliseconds. */
  wait: number;
}

const KNOWN: readonly Known[] = [
  // Lever's "Current location": plain blocks, drawn once the site's own lookup answers, which
  // took up to a few seconds on the real page.
  {
    hosts: ['jobs.lever.co', 'jobs.eu.lever.co'],
    box: 'input[name="location"]',
    result: '.dropdown-container .dropdown-location',
    none: '.dropdown-container .dropdown-no-results',
    busy: '.dropdown-container .dropdown-loading-results',
    wait: 5000,
  },
];

/** A site's own list for one box, as it stands when asked. */
export interface SiteList {
  /** The results it shows now. */
  results: () => Element[];
  /** Whether the site says it found nothing. */
  none: () => boolean;
  /**
   * Starts watching the list, before words are typed into its box, and gives a way to ask
   * whether the site has answered them since. What the list shows when the watch begins is left
   * from an earlier lookup, and a site may leave it drawn while the next one is out: so it has
   * answered only once what it shows has changed, it isn't saying it's still looking, and it
   * shows results or says there are none.
   */
  watch: () => () => boolean;
  /** How long to give its lookup. */
  wait: number;
}

/**
 * The list a site draws for this box, when it's one fillfree knows. Such a box is a typeahead,
 * though nothing on it says so: words go in, and only a result taken from its list counts.
 */
export function siteListOf(
  box: Element,
  host = box.ownerDocument.location.hostname,
): SiteList | undefined {
  const known = KNOWN.find((each) => each.hosts.includes(host) && box.matches(each.box));
  const holder = box.parentElement;
  if (known === undefined || holder === null) return undefined;
  const shown = (selector: string) =>
    [...holder.querySelectorAll(selector)].filter((each) => seen(each));
  const results = () => shown(known.result);
  const none = () => shown(known.none).length > 0;
  const watch = () => {
    const before = { results: results(), none: none() };
    let changed = false;
    return () => {
      const now = results();
      changed ||=
        none() !== before.none ||
        now.length !== before.results.length ||
        now.some((result, index) => result !== before.results[index]);
      return changed && shown(known.busy).length === 0 && (now.length > 0 || none());
    };
  };
  return { results, none, watch, wait: known.wait };
}
