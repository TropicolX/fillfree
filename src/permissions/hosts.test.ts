import { describe, expect, it } from 'vitest';
import {
  APPLICATION_PAGES,
  ASK_FIRST_PAGES,
  isApplicationPage,
  isAskFirstPage,
  isOnlyRead,
  OPTIONAL_HOSTS,
  REQUIRED_HOSTS,
  takesPageScript,
} from './hosts';

/**
 * The patterns in SPEC 2.7's table of required host permissions, one per row, kept here so that
 * changing a required site takes an edit to this list in the same PR.
 */
const SPEC_HOSTS = [
  'https://boards-api.greenhouse.io/*',
  'https://api.lever.co/*',
  'https://api.eu.lever.co/*',
  'https://api.ashbyhq.com/*',
  'https://apply.workable.com/*',
  'https://*.recruitee.com/*',
  'https://*.teamtailor.com/*',
  'https://*.jobs.personio.de/*',
  'https://hacker-news.firebaseio.com/*',
  'https://hn.algolia.com/*',
  'https://remoteok.com/*',
  'https://himalayas.app/*',
  'https://startup.jobs/*',
  'https://api.startup.jobs/*',
  'https://www.workatastartup.com/*',
  'https://*.applytojob.com/*',
  'https://*.bamboohr.com/*',
  'https://*.careerplug.com/*',
  'https://*.gupy.io/*',
  'https://*.hire.trakstar.com/*',
  'https://*.homerun.co/*',
  'https://*.pinpointhq.com/*',
  'https://*.softgarden.io/*',
  'https://recruiting.paylocity.com/*',
  'https://www.applitrack.com/*',
  'https://*.myworkdayjobs.com/*',
  'https://*.myworkdaysite.com/*',
  'https://boards.greenhouse.io/*',
  'https://job-boards.greenhouse.io/*',
  'https://boards.eu.greenhouse.io/*',
  'https://job-boards.eu.greenhouse.io/*',
  'https://jobs.lever.co/*',
  'https://jobs.eu.lever.co/*',
  'https://jobs.ashbyhq.com/*',
  'https://*.jobs.personio.com/*',
  'https://www.linkedin.com/*',
];

describe('site access in the manifest', () => {
  it('requires exactly the sites SPEC 2.7 lists', () => {
    const required = REQUIRED_HOSTS.map((host) => host.pattern);
    expect(SPEC_HOSTS).toHaveLength(required.length);
    expect([...required].sort()).toEqual([...SPEC_HOSTS].sort());
  });

  it('requires only named sites, or the subdomains of one named site, over https', () => {
    for (const { pattern } of REQUIRED_HOSTS) {
      expect(pattern).toMatch(/^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/\*$/);
    }
  });

  it('reads pages only on sites it already requires, and LinkedIn only when the person asks', () => {
    const required = new Set<string>(REQUIRED_HOSTS.map((host) => host.pattern));
    for (const pattern of [...APPLICATION_PAGES, ...ASK_FIRST_PAGES]) {
      expect(required.has(pattern)).toBe(true);
    }
    // Where it comes only to read postings, it puts nothing into a page by itself.
    expect([...APPLICATION_PAGES, ...ASK_FIRST_PAGES].filter(isOnlyRead)).toEqual([]);
    expect(ASK_FIRST_PAGES).toEqual(['https://www.linkedin.com/*']);
    expect(isAskFirstPage('https://www.linkedin.com/jobs/view/4100')).toBe(true);
    expect(isAskFirstPage('https://job-boards.greenhouse.io/acme/jobs/4100')).toBe(false);
    // The public job-board APIs are fetched, never read as pages.
    expect(
      APPLICATION_PAGES.filter((pattern) => /api\.|boards-api|hn\.|firebaseio/.test(pattern)),
    ).toEqual([]);
    expect(APPLICATION_PAGES.filter((pattern) => pattern.includes('linkedin'))).toEqual([]);
  });

  it('knows an application page by its address, as the browser matches the list', () => {
    // Each pattern covers an address made from it, and Workday's covers any employer's.
    for (const pattern of APPLICATION_PAGES) {
      const address = pattern
        .replace('*.', 'acme.wd5.')
        .replace('/*', '/acme/jobs/4100?source=feed');
      expect([address, isApplicationPage(address)]).toEqual([address, true]);
    }
    expect(isApplicationPage('https://myworkdayjobs.com/acme')).toBe(true);
    expect(isApplicationPage('https://ferries.na.teamtailor.com/jobs/4100-pilot')).toBe(true);
    for (const elsewhere of [
      // Fetched, never read as a page.
      'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
      'https://www.linkedin.com/jobs/view/4100',
      // A look-alike: the list's host is only the end of this one's name.
      'https://jobs.lever.co.example.com/acme',
      'https://notmyworkdayjobs.com/acme',
      // A board's own pages, beside its employers': its site, and where recruiters work.
      'https://recruitee.com/features',
      'https://app.recruitee.com/candidates/4100',
      'https://auth.recruitee.com/login',
      'https://www.teamtailor.com/pricing',
      'https://app.teamtailor.com/companies/4100',
      'https://app.na.teamtailor.com/companies/4100',
      // Personio's own site and app are beside its employers' boards, not among them.
      'https://www.personio.de/preise',
      'https://ferries.personio.de/login',
      // The same host over plain http, which no pattern lists.
      'http://jobs.lever.co/acme',
      'chrome-extension://abcdefghijklmnop/sidepanel.html',
      'about:blank',
      '',
      'not an address',
    ]) {
      expect([elsewhere, isApplicationPage(elsewhere)]).toEqual([elsewhere, false]);
    }
  });

  it('puts its page script only into pages of sites it doesn’t come allowed on', () => {
    for (const allowed of [
      'https://careers.practice-studio.example/jobs/harbour-pilot/apply',
      'http://localhost:4100/apply',
      // A look-alike of a required site is a site of its own.
      'https://jobs.lever.co.example.com/acme',
      // It comes only to read postings here, and is asked for as any other site.
      'https://northwind.bamboohr.com/careers/41',
      'https://northwind.hire.trakstar.com/jobs/41',
    ]) {
      expect([allowed, takesPageScript(allowed)]).toEqual([allowed, true]);
    }
    for (const required of [
      // The manifest puts it into the boards' pages and LinkedIn by itself.
      'https://job-boards.greenhouse.io/practice-studio/jobs/4100',
      'https://acme.wd5.myworkdayjobs.com/en-US/careers/job/4100/apply',
      'https://www.linkedin.com/jobs/view/4100',
      // The feed's sites are for the feed alone.
      'https://remoteok.com/remote-jobs/4100',
      'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
      'chrome://extensions/',
      'about:blank',
      'not an address',
    ]) {
      expect([required, takesPageScript(required)]).toEqual([required, false]);
    }
  });

  it('leaves every other site optional', () => {
    expect(OPTIONAL_HOSTS).toEqual(['https://*/*', 'http://*/*']);
  });
});
