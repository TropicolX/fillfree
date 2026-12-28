import { describe, expect, it } from 'vitest';
import { readSitemap } from './sitemap';

const SITE = 'https://careers.northwind.example';

describe('a site’s list of its pages', () => {
  it('is its pages, each once, less what isn’t an address', () => {
    const file = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc> ${SITE}/jobs/1-harbour-pilot </loc><lastmod>2027-01-04</lastmod></url>
        <url><loc><![CDATA[${SITE}/jobs?id=2&lang=en]]></loc></url>
        <url><loc>${SITE}/jobs?id=2&amp;lang=en</loc></url>
        <url><loc>/jobs/3</loc></url>
        <url><loc>https://</loc></url>
        <url><loc>mailto:jobs@northwind.example</loc></url>
        <url><lastmod>2027-01-04</lastmod></url>
      </urlset>`;
    expect(readSitemap(file)).toEqual({
      kind: 'pages',
      pages: [`${SITE}/jobs/1-harbour-pilot`, `${SITE}/jobs?id=2&lang=en`],
    });
  });

  it('is the files it’s in, where there’s more than one', () => {
    const file = `<sm:sitemapindex xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9">
        <sm:sitemap><sm:loc>${SITE}/jobs-1.xml</sm:loc></sm:sitemap>
        <sm:sitemap><sm:loc>${SITE}/jobs-2.xml</sm:loc></sm:sitemap>
      </sm:sitemapindex>`;
    const files = [`${SITE}/jobs-1.xml`, `${SITE}/jobs-2.xml`];
    expect(readSitemap(file)).toEqual({ kind: 'index', files });
  });

  it('is the pages a feed of its jobs goes to, on some', () => {
    const file = `<?xml version="1.0" encoding="UTF-8" ?>
      <rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>
        <title>Jobs at Northwind Freight</title><link>${SITE}</link>
        <item><title>Harbour Pilot (Haarlem, NL)</title><link>${SITE}/job/Pilot-&-Crew/1/</link>
          <description><![CDATA[<p>Bring ships in.</p>]]></description><g:location>Haarlem</g:location></item>
        <item><title>Cook (Kelpwick, GB)</title><link>${SITE}/job/Cook/2/</link></item>
      </channel></rss>`;
    const pages = [`${SITE}/job/Pilot-&-Crew/1/`, `${SITE}/job/Cook/2/`];
    expect(readSitemap(file)).toEqual({ kind: 'pages', pages });
  });

  it('is nothing where it’s another file, or cut short', () => {
    expect(readSitemap('<!doctype html><html><body>Not found</body></html>')).toBeUndefined();
    expect(readSitemap(`<urlset><url><loc>${SITE}/jobs/1</loc></url>`)).toBeUndefined();
    expect(readSitemap('<rss></rss>')).toBeUndefined();
    expect(readSitemap('')).toBeUndefined();
  });
});
