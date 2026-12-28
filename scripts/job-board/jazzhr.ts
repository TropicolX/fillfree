import { postingOf } from '../../src/boards/listed';
import { plainWords } from '../../src/feed/plain-words';
import { siteNameIn } from '../../src/page/posting/posting-data';
import { namedInList } from './company';
import { dataOn, jobOnPage } from './job-page';
import { readSitemap } from './sitemap';
import type { InList, ListingAll } from './systems';

/*
 * The jobs of employers on JazzHR. For search engines, it lists the pages of everyone's jobs in five
 * files, which each employer's robots.txt names. A job's page has its data as any careers site's
 * does (`job-page.ts`), but only for some 90 days from when it's posted, and many are open longer.
 * So what the page shows is read too.
 */

const DOMAIN = 'applytojob.com';

/** A job's page: its own name, which leads there alone, and its title. */
const PAGE = /^\/(apply\/[\w-]+)(?:\/([^/]*))?\/?$/;

/** What a page shows of its job, in the layout JazzHR gives them: few employers have another. */
const TITLE = /<div class='job-header'>[^<]*<div[^>]*>[^<]*<h2>([^<]*)<\/h2>/;
const PLACE = /<div title="Location">\s*<i [^>]*><\/i>([^<]*)<\/div>/;
/** Its words are the employer's own markup, up to the buttons that come after them. */
const WORDS = /id="job-description">([\s\S]*?)<div class="resumator-mobile-apply-wrapper\b/;

const shownBy = (part: RegExp, page: string) => plainWords(part.exec(page)?.[1] ?? '');

/** The place shown of a job that's done from home, whatever town it's under. */
const REMOTE = 'Remote';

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
    if (typeof data !== 'string') return undefined;
    const [title, place] = [shownBy(TITLE, data), shownBy(PLACE, data)];
    const job = jobOnPage(data);
    if (job !== undefined) {
      const { places: _places, countries: _countries, ...rest } = job.listed;
      // A town outside the US has its country where it's shown, and not in the data.
      const isShown = place !== '' && place !== REMOTE;
      const listed = isShown ? { ...rest, place } : job.listed;
      return { listed, company: namedInList({ name: job.company }) };
    }
    if (title === '') return undefined;
    const listed = { title, place, ...postingOf([{ markup: WORDS.exec(data)?.[1] ?? '' }]) };
    return { listed, company: namedInList({ name: siteNameIn(dataOn(data)) }) };
  },
};
