/*
 * The pages of a crawl of the web that look like a job's on its employer's own site, or like the list
 * of them, by nothing but their addresses. A crawl's index has a line for each of its billions of
 * pages, in order, so those of a site are together.
 */

/** What a site calls the part of it that has its jobs, in the languages sites were seen to. */
const JOBS = [
  'careers?|jobs?|team/jobs|positions?|roles?|employment|recruitment|hiring',
  '(?:careers?-|job-|employment-)?opportunities',
  'openings?|job-?openings?|current-openings|open-?(?:positions?|roles?)|job-?offers?',
  'vacanc(?:y|ies)|current-vacancies|join-?us|join-our-team|work-?with-?us|work-?for-?us',
  'karriere|stellen(?:angebote?|anzeigen?)?|vacatures?',
  'emplois?|offres?-d-?emploi|recrutement|carrieres?|empleos?|trabajos?|trabaja-con-nosotros',
  'vagas?|trabalhe-conosco|lavora-con-noi',
  'jobb|lediga-(?:jobb|tjanster)|rekrytering|ledige-stillinger|tyopaikat|kariera?|praca',
].join('|');
/** What that can be in: a language, then what the site says of the company. */
const BEFORE =
  '(?:[a-z]{2}(?:[-_][a-z]{2})?/)?' +
  '(?:(?:about(?:-us)?|company|corporate|ueber-uns|info|pages|who-we-are|unternehmen|our-company)/)?';
/** A page's name there, up to two folders further down. */
const IN_JOBS = new RegExp(
  `^/${BEFORE}(?:${JOBS})/(?:[a-z0-9_-]{2,40}/){0,2}([^/?#]{4,}?)(?:\\.\\w+)?/?$`,
  'i',
);

/** The page that lists them all, by where it is: "/en/about-us/careers.html". */
const IS_LIST = new RegExp(`^/${BEFORE}(?:${JOBS})(?:\\.\\w+)?/?$`, 'i');

/** A folder that says no more than that there are jobs in it, or in which language. */
const SAYS_NONE = new RegExp(`^(?:${JOBS}|[a-z]{2}(?:[-_][a-z]{2})?)$`, 'i');
export const saysNoJob = (folder: string): boolean => SAYS_NONE.test(folder);

/** How a host starts that has nothing but jobs. */
const JOBS_HOST = [
  'careers?|jobs?|hiring|join|work|workwithus|recruiting|recruitment|karriere|stellen|vacatures',
  'werkenbij|emploi|empleo|vagas|jobb|rekrytering|kariera|praca',
].join('|');
const IS_JOBS_HOST = new RegExp(`^(?:www\\.)?(?:${JOBS_HOST})\\.`);
export const isJobsHost = (host: string): boolean => IS_JOBS_HOST.test(host);
/** A page's name anywhere on one, up to three folders down. */
const ON_JOBS_HOST = /^\/(?:[^/?#]{2,60}\/){0,3}([^/?#]{4,}?)(?:\.\w+)?\/?$/;

/** A title, of two words or more, or a number: "night-pilot", "48213". */
const NAMES_ONE = /\p{L}[-_+ ][\p{L}\d(]|\d{4,}/u;
/** What's beside the jobs and named like one: lists of them, what a site says of working there, a year. */
const IS_NONE = new RegExp(
  `^(?:${[
    'sign-(?:up|in)|log-in|apply-now|all-jobs|job-search|job-listings?|hiring-process',
    'our-(?:people|culture|values|benefits|process)',
    '(?:privacy|terms|cookie|diversity|equal|about|life-at|why-|how-we).*',
    '(?:19|20)\\d\\d',
  ].join('|')})$`,
  'i',
);

/** A page's name as it's read: "köln" for "k%C3%B6ln", whose "%" stands between no two words. */
function readable(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** Whether a page looks like a job's, by its host and its path. */
export function looksLikeJob(host: string, path: string): boolean {
  const found = IN_JOBS.exec(path) ?? (IS_JOBS_HOST.test(host) ? ON_JOBS_HOST.exec(path) : null);
  const [, name = ''] = found ?? [];
  return NAMES_ONE.test(readable(name)) && !IS_NONE.test(name);
}

/** Whether a page looks like the list of a site's jobs, by the same. */
export const looksLikeList = (host: string, path: string): boolean =>
  IS_LIST.test(path) || (path === '/' && IS_JOBS_HOST.test(host));

/**
 * How an index's line starts where its page may be one of those, for `grep`, which goes through a
 * file many times as fast as Node. A host is there from its end: "com,example,jobs)/night-pilot".
 */
export const MAY_BE_JOB = [
  '^[^)]*\\)/([^ ?]*/)?(career|job|karriere|vacan|vacatur|join|work|open|position|emploi|recrut',
  'carriere|stelle|lavora|trabaj|empleo|employment|current|hiring|recruit|trabalhe|vaga|rekryt',
  'ledig|karier|praca|offre|opportunit|role|tyopaik|team/jobs)',
  `^[a-z0-9-]+(,[a-z0-9-]+)+,(${JOBS_HOST})\\)/`,
].join('|');

/** Where a crawl has a page as it read it: in which of its files, and which part of that. */
export interface PageAt {
  address: string;
  file: string;
  from: number;
  length: number;
}

/** A site with pages that look like jobs': how many the crawl read, and a few of them. */
export interface WithJobs {
  host: string;
  pages: number;
  some: PageAt[];
  /** The page that looks like the list of them, the one with the shortest address. */
  list?: PageAt;
}
/** How many of a site's are kept, */
const KEPT = 3;
/** and which later ones take the first ones' place, so that they're from all over a bigger site. */
const LATER = [8, 32, 128, 512];

/** An index's line, after its page's key and its time. */
type Line = Partial<
  Record<'url' | 'status' | 'mime-detected' | 'filename' | 'offset' | 'length', string>
>;
const lineOf = (line: string): Line => {
  try {
    return JSON.parse(line.replace(/^\S+ \S+ /, '')) as Line;
  } catch {
    // Cut short, where a file was.
    return {};
  }
};

/** The sites that have such pages, or a list, by some of an index's lines. */
export async function sitesWithJobs(lines: AsyncIterable<string>): Promise<WithJobs[]> {
  const sites = new Map<string, WithJobs>();
  for await (const line of lines) {
    const { url = '', status, filename = '', offset, length, ...rest } = lineOf(line);
    const isPage = status === '200' && rest['mime-detected']?.includes('html') === true;
    if (!isPage || !URL.canParse(url)) continue;
    const { host, pathname } = new URL(url);
    const isJob = looksLikeJob(host, pathname);
    if (!isJob && !looksLikeList(host, pathname)) continue;
    const site = sites.get(host) ?? { host, pages: 0, some: [] };
    sites.set(host, site);
    const page = { address: url, file: filename, from: Number(offset), length: Number(length) };
    if (!isJob) {
      if (url.length < (site.list?.address.length ?? Infinity)) site.list = page;
      continue;
    }
    site.pages += 1;
    if (site.some.length === KEPT && !LATER.includes(site.pages)) continue;
    site.some = [...site.some, page].slice(-KEPT);
  }
  return [...sites.values()];
}
