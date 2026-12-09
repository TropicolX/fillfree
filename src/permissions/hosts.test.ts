import { describe, expect, it } from 'vitest';
import {
  APPLICATION_PAGES,
  ASK_FIRST_PAGES,
  isApplicationPage,
  isAskFirstPage,
  OPTIONAL_HOSTS,
  REQUIRED_HOSTS,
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
  'https://hacker-news.firebaseio.com/*',
  'https://hn.algolia.com/*',
  'https://remoteok.com/*',
  'https://himalayas.app/*',
  'https://*.myworkdayjobs.com/*',
  'https://*.myworkdaysite.com/*',
  'https://boards.greenhouse.io/*',
  'https://job-boards.greenhouse.io/*',
  'https://boards.eu.greenhouse.io/*',
  'https://job-boards.eu.greenhouse.io/*',
  'https://jobs.lever.co/*',
  'https://jobs.eu.lever.co/*',
  'https://jobs.ashbyhq.com/*',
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
    for (const elsewhere of [
      // Fetched, never read as a page.
      'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
      'https://www.linkedin.com/jobs/view/4100',
      // A look-alike: the list's host is only the end of this one's name.
      'https://jobs.lever.co.example.com/acme',
      'https://notmyworkdayjobs.com/acme',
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

  it('leaves every other site optional', () => {
    expect(OPTIONAL_HOSTS).toEqual(['https://*/*', 'http://*/*']);
  });
});
