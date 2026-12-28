import { namedInList } from './company';
import { jobOnPage } from './job-page';
import { readSitemap } from './sitemap';
import type { InList, ListingAll } from './systems';

/*
 * The jobs of employers on JazzHR. For search engines, it lists the pages of everyone's jobs in five
 * files, which each employer's robots.txt names, and a job's page has its data as any careers site's
 * does (`job-page.ts`).
 */

const DOMAIN = 'applytojob.com';

/** A job's page: its own name, which leads there alone, and its title. */
const PAGE = /^\/(apply\/[\w-]+)(?:\/([^/]*))?\/?$/;

export const jazzhr: ListingAll = {
  domain: DOMAIN,
  lists: ['0', '1', '2', '3', '4'].map((file) => `https://app.jazz.co/feeds/google/xml/${file}`),
  readLists(file) {
    const list = readSitemap(file);
    if (list?.kind !== 'pages') return undefined;
    const byHost = new Map<string, InList[]>();
    for (const address of list.pages) {
      const { hostname, pathname } = new URL(address);
      const [, page, title = ''] = PAGE.exec(pathname) ?? [];
      if (page === undefined || !hostname.endsWith(`.${DOMAIN}`)) continue;
      const theirs = byHost.get(hostname) ?? [];
      theirs.push({ page, said: title });
      byHost.set(hostname, theirs);
    }
    return byHost;
  },
  postingAt: (host, page) => `https://${host}/${page}`,
  postingIs: 'page',
  readPosting(data) {
    const job = typeof data === 'string' ? jobOnPage(data) : undefined;
    return job && { listed: job.listed, company: namedInList({ name: job.company }) };
  },
};
