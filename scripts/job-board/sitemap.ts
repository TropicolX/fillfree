import { allIn, readXml, saidIn, type XmlElement } from '../../src/boards/xml';

/*
 * A site's own list of its pages (sitemaps.org), which it keeps for search engines: one file, or
 * more with a file that lists them. Some careers sites put a feed of their jobs there instead. It has
 * each one's whole posting, but the job's own page says more of it, and says whose it is better.
 */

export type Sitemap =
  /** A list of other files, each a sitemap. */
  { kind: 'index'; files: string[] } | { kind: 'pages'; pages: string[] };

/** The addresses in a list, each once, that a browser could go to. */
const addressesIn = (list: XmlElement, each: string, at = 'loc'): string[] => [
  ...new Set(
    allIn(list, each)
      .map((one) => saidIn(one, at))
      .filter((address) => /^https?:\/\//i.test(address) && URL.canParse(address)),
  ),
];

/** What a sitemap has, or nothing where it's another file: a page that says there's none, say. */
export function readSitemap(file: string): Sitemap | undefined {
  const list = readXml(file);
  if (list === undefined) return undefined;
  switch (list.name) {
    case 'sitemapindex':
      return { kind: 'index', files: addressesIn(list, 'sitemap') };
    case 'urlset':
      return { kind: 'pages', pages: addressesIn(list, 'url') };
    case 'rss': {
      const [channel] = allIn(list, 'channel');
      return channel && { kind: 'pages', pages: addressesIn(channel, 'item', 'link') };
    }
    default:
      return undefined;
  }
}
