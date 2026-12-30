import { namedInList } from './company';
import { jobOnPage } from './job-page';
import { readSitemap } from './sitemap';
import type { InList, ListingEach } from './systems';

/*
 * The systems whose careers sites are read as any site made for search engines is: an employer's
 * sitemap has the pages of the jobs it has open, and each page has its job as data.
 */

interface How {
  /** The addresses that are a job's, without their host, and the part that tells it from others. */
  jobs: RegExp;
  /** What's on the page of one that isn't a job to apply for. */
  notOne?: RegExp;
}

const on = (domain: string, { jobs, notOne }: How): ListingEach => ({
  domain,
  listAt: (host) => `https://${host}/sitemap.xml`,
  listIs: 'file',
  readList(data) {
    const map = readSitemap(String(data));
    if (map?.kind !== 'pages') return undefined;
    // An employer with a domain of its own has its pages there, where the ones here lead.
    return map.pages.flatMap((address): InList[] => {
      const [, page] = jobs.exec(new URL(address).pathname) ?? [];
      return page === undefined ? [] : [{ page, said: '' }];
    });
  },
  postingAt: (host, page) => `https://${host}/${page}`,
  postingIs: 'page',
  readPosting(data) {
    const page = String(data);
    const job = notOne?.test(page) === true ? undefined : jobOnPage(page);
    return job && { listed: job.listed, company: namedInList({ name: job.company }) };
  },
});

export const bySitemap: readonly ListingEach[] = [
  // Its own page can be for people who'd like to be thought of later.
  on('gupy.io', {
    jobs: /^\/(jobs\/\d+)$/,
    notOne: /"jobType":"vacancy_type_talent_pool"/,
  }),
  on('hire.trakstar.com', { jobs: /^\/(jobs\/\w+)\/?$/ }),
  // Its sitemap has other pages of an employer's beside its jobs', but only those can be applied to.
  on('homerun.co', { jobs: /^\/([\w-]+)\/[a-z]{2}\/apply$/ }),
  // A job's title comes after its number, and can be another the next time.
  on('softgarden.io', { jobs: /^\/(job\/\d+)(?:\/|$)/ }),
];
