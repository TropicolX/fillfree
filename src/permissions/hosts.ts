/** The feed: public job-board APIs (SPEC 4.3). */
const FEED = [
  { pattern: 'https://boards-api.greenhouse.io/*', use: 'Greenhouse job boards, for the feed' },
  { pattern: 'https://api.lever.co/*', use: 'Lever job boards, for the feed' },
  { pattern: 'https://api.eu.lever.co/*', use: 'Lever job boards in the EU, for the feed' },
  { pattern: 'https://api.ashbyhq.com/*', use: 'Ashby job boards, for the feed' },
  {
    pattern: 'https://apply.workable.com/*',
    use: 'Workable job boards, for the feed and applying',
  },
  { pattern: 'https://*.recruitee.com/*', use: 'Recruitee job boards, for the feed and applying' },
  {
    pattern: 'https://*.teamtailor.com/*',
    use: 'Teamtailor job boards, for the feed and applying',
  },
  {
    pattern: 'https://*.jobs.personio.de/*',
    use: 'Personio job boards, for the feed and applying',
  },
  {
    pattern: 'https://hacker-news.firebaseio.com/*',
    use: 'Hacker News’ “Who is hiring” and Y Combinator’s jobs, for the feed',
  },
  {
    pattern: 'https://hn.algolia.com/*',
    use: 'Finding each month’s “Who is hiring” thread, for the feed',
  },
  { pattern: 'https://remoteok.com/*', use: 'RemoteOK jobs, for the feed' },
  { pattern: 'https://himalayas.app/*', use: 'Himalayas jobs, for the feed' },
  { pattern: 'https://startup.jobs/*', use: 'Startup Jobs’ newest jobs, for the feed' },
  {
    pattern: 'https://api.startup.jobs/*',
    use: 'Startup Jobs’ jobs, for the feed, with a key of yours',
  },
  { pattern: 'https://www.workatastartup.com/*', use: 'Work at a Startup’s jobs, for the feed' },
] as const;

/**
 * The systems on which many employers have a careers site (`src/boards/job-systems.ts`), whose jobs
 * the job board has: fillfree reads a job's posting there as it's opened, and nothing else. Forms
 * are there too, and on some an employer's own staff sign in, so the person is still asked before
 * fillfree is on one of their pages (`isOnlyRead`). Gem and Zoho Recruit let any page read theirs.
 */
const JOB_SYSTEMS = [
  { pattern: 'https://*.applytojob.com/*', use: 'Postings on JazzHR, as you open a job' },
  { pattern: 'https://*.bamboohr.com/*', use: 'Postings on BambooHR, as you open a job' },
  { pattern: 'https://*.careerplug.com/*', use: 'Postings on CareerPlug, as you open a job' },
  { pattern: 'https://*.gupy.io/*', use: 'Postings on Gupy, as you open a job' },
  { pattern: 'https://*.hire.trakstar.com/*', use: 'Postings on Trakstar, as you open a job' },
  { pattern: 'https://*.homerun.co/*', use: 'Postings on Homerun, as you open a job' },
  { pattern: 'https://*.pinpointhq.com/*', use: 'Postings on Pinpoint, as you open a job' },
  { pattern: 'https://*.softgarden.io/*', use: 'Postings on softgarden, as you open a job' },
  {
    pattern: 'https://recruiting.paylocity.com/*',
    use: 'Postings on Paylocity, as you open a job',
  },
  { pattern: 'https://www.applitrack.com/*', use: 'Postings on AppliTrack, as you open a job' },
] as const;

/** Applying: autofill, Ask AI, the agent and spotting a finished application (SPEC 4.7 to 4.11). */
const APPLYING = [
  { pattern: 'https://*.myworkdayjobs.com/*', use: 'Applying on Workday' },
  { pattern: 'https://*.myworkdaysite.com/*', use: 'Applying on Workday' },
  { pattern: 'https://boards.greenhouse.io/*', use: 'Applying on Greenhouse' },
  { pattern: 'https://job-boards.greenhouse.io/*', use: 'Applying on Greenhouse' },
  { pattern: 'https://boards.eu.greenhouse.io/*', use: 'Applying on Greenhouse in the EU' },
  { pattern: 'https://job-boards.eu.greenhouse.io/*', use: 'Applying on Greenhouse in the EU' },
  { pattern: 'https://jobs.lever.co/*', use: 'Applying on Lever' },
  { pattern: 'https://jobs.eu.lever.co/*', use: 'Applying on Lever in the EU' },
  { pattern: 'https://jobs.ashbyhq.com/*', use: 'Applying on Ashby' },
  { pattern: 'https://*.jobs.personio.com/*', use: 'Applying on Personio' },
  {
    pattern: 'https://www.linkedin.com/*',
    use: 'Easy Apply, Ask AI and saving a job or person, each when you start it',
  },
] as const;

/**
 * The sites fillfree may use without asking (SPEC 2.7), each with what it's for, as Settings lists
 * them: only the job boards and ATS domains the spec supports. SPEC 2.7 lists the same patterns,
 * and hosts.test.ts keeps the two the same. A required site added after the first store release
 * would disable fillfree for existing users until they approve it, so sites added after that
 * release are optional instead.
 */
export const REQUIRED_HOSTS = [...FEED, ...JOB_SYSTEMS, ...APPLYING] as const;

/**
 * Where fillfree's page reader runs and the side panel reads the form by itself: the application
 * pages of the applicant-tracking sites. With `ASK_FIRST_PAGES` it is the content script's match
 * list. A site the person allows later is read through the script put into its page as the panel
 * or a run finds nothing answering there (`takesPageScript`), not through this list.
 */
export const APPLICATION_PAGES = [
  'https://boards.greenhouse.io/*',
  'https://job-boards.greenhouse.io/*',
  'https://boards.eu.greenhouse.io/*',
  'https://job-boards.eu.greenhouse.io/*',
  'https://jobs.lever.co/*',
  'https://jobs.eu.lever.co/*',
  'https://jobs.ashbyhq.com/*',
  'https://apply.workable.com/*',
  'https://*.recruitee.com/*',
  'https://*.teamtailor.com/*',
  'https://*.jobs.personio.de/*',
  'https://*.jobs.personio.com/*',
  'https://*.myworkdayjobs.com/*',
  'https://*.myworkdaysite.com/*',
] as const;

/**
 * The names a board where each employer has a host of its own (Recruitee, Teamtailor) keeps for
 * pages of its own: its site, its sign-in, and where recruiters work.
 */
export const BOARDS_OWN: ReadonlySet<string> = new Set([
  'www',
  'api',
  'app',
  'auth',
  'blog',
  'docs',
  'go',
  'help',
  'status',
  'support',
]);

/** Where those boards are: Teamtailor has hosts of its own in North America and Australia. */
const BOARDS_AT = ['recruitee.com', 'teamtailor.com', 'na.teamtailor.com', 'au.teamtailor.com'];

/**
 * The pages `APPLICATION_PAGES` covers that are never an application, as they're a board's own:
 * fillfree's page reader isn't put there, and the side panel reads nothing there by itself.
 */
export const NOT_APPLICATIONS = BOARDS_AT.flatMap((board) =>
  ['', ...[...BOARDS_OWN].map((name) => `${name}.`)].map((name) => `https://${name}${board}/*`),
);

/**
 * Whether a pattern as they're written here (a host, or `*.` and a domain, with any path) covers a
 * URL. One for every site covers none, as it names none.
 */
export function covers(pattern: string, url: URL): boolean {
  const [scheme = '', rest = ''] = pattern.split('://');
  const host = rest.slice(0, rest.indexOf('/'));
  if (url.protocol !== `${scheme}:`) return false;
  // `*.example.com` is example.com and everything under it, as the browser reads it.
  return host.startsWith('*.')
    ? url.hostname === host.slice(2) || url.hostname.endsWith(host.slice(1))
    : url.hostname === host;
}

/**
 * Whether the side panel reads the form at this address by itself: one of `APPLICATION_PAGES`,
 * and no page of the board's own.
 */
export function isApplicationPage(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return (
    APPLICATION_PAGES.some((pattern) => covers(pattern, url)) &&
    !NOT_APPLICATIONS.some((pattern) => covers(pattern, url))
  );
}

/**
 * Where fillfree's page reader runs, but reads a form only when the person asks, a page at a time:
 * LinkedIn, where it fills Easy Apply (SPEC 2.4). Its script there adds nothing to the page and
 * reads nothing until the side panel asks, and the panel asks only at the person's press (SPEC
 * 2.6).
 */
export const ASK_FIRST_PAGES = ['https://www.linkedin.com/*'] as const;

/** Whether the side panel reads the form at this address only when the person asks. */
export function isAskFirstPage(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return ASK_FIRST_PAGES.some((pattern) => covers(pattern, url));
}

/** Whether an address is on one of the sites fillfree requires (`REQUIRED_HOSTS`). */
export const isRequiredSite = (url: URL): boolean =>
  REQUIRED_HOSTS.some(({ pattern }) => covers(pattern, url));

const ONLY_READ = new Set<string>(JOB_SYSTEMS.map(({ pattern }) => pattern));
/** Whether a pattern is one fillfree came with to read postings alone: no leave to be on a page. */
export const isOnlyRead = (pattern: string): boolean => ONLY_READ.has(pattern);

/** Whether an address is on a site fillfree comes allowed on: one it requires, and not only to read. */
export const comesAllowed = (url: URL): boolean =>
  REQUIRED_HOSTS.some(({ pattern }) => !isOnlyRead(pattern) && covers(pattern, url));

/**
 * Whether fillfree's page script may be put into a page at this address, once the person lets
 * fillfree use its site (`src/app/panel/page-script.ts`): any web page but those of the sites
 * fillfree comes allowed on, where the manifest puts it in by itself (`APPLICATION_PAGES`,
 * `ASK_FIRST_PAGES`) or which are for the feed alone.
 */
export function takesPageScript(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  return !comesAllowed(url);
}

/**
 * A browser only lets an extension ask for a site its manifest lists as optional, so these cover every
 * site. They grant nothing until the user allows one site (SPEC 2.7).
 */
export const OPTIONAL_HOSTS = ['https://*/*', 'http://*/*'] as const;
