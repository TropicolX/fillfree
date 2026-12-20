/*
 * A report of a problem, put together on the device (SPEC 4.15): fillfree's version, the browser
 * and its system, the application site by its name, the step, the error's code, and the person's
 * note. Nothing else goes in: no page's address or words, no answers, profile or resume. An error
 * opens the report through its link, which carries the code, the site's name and the step only;
 * the person sends it themselves, by email or as a GitHub issue, and fillfree sends nothing.
 */

/** The application sites a report names, by their hosts; any other is "another site". */
const SITES = [
  [/^(?:[a-z0-9-]+\.)+myworkdayjobs\.com$|^(?:[a-z0-9-]+\.)+myworkdaysite\.com$/u, 'Workday'],
  [/^(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io$/u, 'Greenhouse'],
  [/^jobs(?:\.eu)?\.lever\.co$/u, 'Lever'],
  [/^jobs\.ashbyhq\.com$/u, 'Ashby'],
  [/^(?:[a-z0-9-]+\.)*linkedin\.com$/u, 'LinkedIn'],
] as const;

export const SITE_NAMES = [
  'Workday',
  'Greenhouse',
  'Lever',
  'Ashby',
  'LinkedIn',
  'another site',
] as const;
export type SiteName = (typeof SITE_NAMES)[number];

/** Where in fillfree it went wrong, in fillfree's words, by the key an error's link carries. */
export const STEPS = {
  form: 'filling the form',
  saving: 'saving a job',
  queue: 'the queue’s run',
  resume: 'reading your resume',
  ai: 'connecting your AI',
  onboarding: 'setting up',
  settings: 'Settings',
  profiles: 'Profiles',
  stories: 'Stories',
  documents: 'Documents',
  jobs: 'Jobs',
  applications: 'Applications',
  interviews: 'Interviews',
} as const;
export type Step = keyof typeof STEPS;

/** An error's code: "E" and three digits. */
const CODE = /^E\d{3}$/u;

/** The most of a note a report keeps. */
export const NOTE_MOST = 1000;

/** The note as kept: trimmed, and cut by characters so an emoji is never split. */
const keptNote = (note = '') => Array.from(note.trim()).slice(0, NOTE_MOST).join('');

/** What an error tells its report: its code, the site's name and the step. */
export interface About {
  code?: string;
  site?: SiteName;
  step?: Step;
}

/** A report as it goes: what the error told it, the version, the browser, and the note. */
export interface Report extends About {
  version: string;
  browser?: string;
  note?: string;
}

/** The site a page is on, as a report names it: never a company's own domain. */
export function siteNamed(address: string): SiteName {
  let host: string;
  try {
    host = new URL(address).hostname.toLowerCase();
  } catch {
    return 'another site';
  }
  return SITES.find(([pattern]) => pattern.test(host))?.[1] ?? 'another site';
}

/** The address of the report on the dashboard, for an error: never the page's own address. */
export function reportAddress(dashboard: string, { code, site, step }: About = {}): string {
  const query = new URLSearchParams();
  if (code !== undefined) query.set('code', code);
  if (site !== undefined) query.set('site', site);
  if (step !== undefined) query.set('step', step);
  const asked = query.toString();
  return `${dashboard}#/report${asked === '' ? '' : `?${asked}`}`;
}

/** What a report's address told it, each part kept only where it's one fillfree gives. */
export function aboutFrom(query: URLSearchParams): About {
  const code = query.get('code') ?? '';
  const site = SITE_NAMES.find((name) => name === query.get('site'));
  const step = Object.keys(STEPS).find((key): key is Step => key === query.get('step'));
  return {
    ...(CODE.test(code) ? { code } : {}),
    ...(site === undefined ? {} : { site }),
    ...(step === undefined ? {} : { step }),
  };
}

const BROWSERS = [
  [/\bEdg\/(\d+)/u, 'Edge'],
  [/\bFirefox\/(\d+)/u, 'Firefox'],
  [/\b(?:Headless)?Chrome\/(\d+)/u, 'Chrome'],
] as const;

const SYSTEMS = [
  [/\bCrOS\b/u, 'ChromeOS'],
  [/\bAndroid\b/u, 'Android'],
  [/\bWindows\b/u, 'Windows'],
  [/\bMacintosh\b|\bMac OS X\b/u, 'macOS'],
  [/\bLinux\b/u, 'Linux'],
] as const;

/** The browser and its system, from its user agent: "Chrome 150 on macOS". */
export function browserOf(agent: string): string | undefined {
  const [named] = BROWSERS.flatMap(([pattern, name]) => {
    const version = pattern.exec(agent)?.[1];
    return version === undefined ? [] : [`${name} ${version}`];
  });
  const system = SYSTEMS.find(([pattern]) => pattern.test(agent))?.[1];
  if (named === undefined) return system;
  return system === undefined ? named : `${named} on ${system}`;
}

/** The report as it's sent, one line a field; a field fillfree doesn't know is left out. */
export function reportText({ code, site, step, version, browser, note }: Report): string {
  const where = [site, step === undefined ? undefined : STEPS[step]].filter(
    (part) => part !== undefined,
  );
  const kept = keptNote(note);
  return [
    ...(code === undefined ? [] : [`Error code: ${code}`]),
    ...(where.length === 0 ? [] : [`Where: ${where.join(', ')}`]),
    `fillfree: ${version}`,
    ...(browser === undefined ? [] : [`Browser: ${browser}`]),
    ...(kept === '' ? [] : [`Note: ${kept}`]),
  ].join('\n');
}

const EMAIL = 'hello@fillfree.app';
const ISSUES = 'https://github.com/TropicolX/fillfree/issues/new';

/** The title an email or an issue takes: "fillfree problem E104". */
export const reportTitle = ({ code }: Report): string =>
  code === undefined ? 'fillfree problem' : `fillfree problem ${code}`;

/** The report as an email to fillfree, in the person's own email app. */
export function emailLink(report: Report): string {
  const subject = encodeURIComponent(reportTitle(report));
  return `mailto:${EMAIL}?subject=${subject}&body=${encodeURIComponent(reportText(report))}`;
}

/** The report as a new issue on the repo's "Report a problem" form, each field from it. */
export function issueLink(report: Report): string {
  const { code, site, step, version, browser, note } = report;
  const kept = keptNote(note);
  const query = new URLSearchParams({
    template: 'bug-report.yml',
    title: reportTitle(report),
    version,
    ...(browser === undefined ? {} : { browser }),
    ...(site === undefined ? {} : { site }),
    ...(step === undefined ? {} : { step: STEPS[step] }),
    ...(code === undefined ? {} : { code }),
    ...(kept === '' ? {} : { note: kept }),
  });
  return `${ISSUES}?${query.toString()}`;
}
