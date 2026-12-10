import { describe, expect, it } from 'vitest';
import {
  aboutFrom,
  browserOf,
  emailLink,
  issueLink,
  NOTE_MOST,
  reportAddress,
  reportText,
  siteNamed,
  type Report,
} from './report';

/* A made-up person's report of a problem, as it's put together on the device. */

const DASHBOARD = 'chrome-extension://abcdefghijklmnop/dashboard.html';
const MAC_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

/** What an error's report link told the report page. */
const aboutOf = (link: string) => aboutFrom(new URLSearchParams(link.split('#/report?')[1] ?? ''));

describe('a report of a problem', () => {
  it('names the five application sites by their hosts, and any other as “another site”', () => {
    expect(
      [
        'https://job-boards.greenhouse.io/practice-studio/jobs/4101',
        'https://boards.eu.greenhouse.io/practice-studio/jobs/4101',
        'https://jobs.lever.co/northwind/4c1d9a7e/apply',
        'https://jobs.eu.lever.co/northwind/4c1d9a7e/apply',
        'https://jobs.ashbyhq.com/northwind/2f3e/application',
        'https://northwind.wd5.myworkdayjobs.com/en-US/careers/job/Harbour-Pilot_R1234',
        'https://wd3.myworkdaysite.com/recruiting/northwind/careers',
        'https://www.linkedin.com/jobs/view/4417702',
      ].map(siteNamed),
    ).toEqual([
      'Greenhouse',
      'Greenhouse',
      'Lever',
      'Lever',
      'Ashby',
      'Workday',
      'Workday',
      'LinkedIn',
    ]);
    expect(
      [
        // A company's own page, with Greenhouse's form in it: its domain is the company's.
        'https://careers.northwind-ferries.example/jobs?gh_jid=4417702',
        'https://apply.workable.com/northwind/j/3A1B2C/apply/',
        'https://greenhouse.io.harbour-ferries.example/jobs/1',
        'not an address',
      ].map(siteNamed),
    ).toEqual(['another site', 'another site', 'another site', 'another site']);
  });

  it('holds nothing of the page, its address, the answers, the profile or the resume', () => {
    const address =
      'https://careers.northwind-ferries.example/apply/4417702?email=ola.brennan%40example.com&ref=harbour-pilot';
    const link = reportAddress(DASHBOARD, { code: 'E304', site: siteNamed(address), step: 'form' });
    // Planted where a later change might read it: the page's address, words from the page, an
    // answer, the profile and the resume, and a site given as a domain.
    const planted = new URLSearchParams(link.split('#/report?')[1]);
    planted.set('address', address);
    planted.set('page', 'Northwind Ferries is hiring a Harbour Pilot');
    planted.set('answer', 'I kept the night crossings running');
    planted.set('profile', 'Ola Brennan, ola.brennan@example.com');
    planted.set('resume', 'Deck officer, Harbour Ferries, 2019 to 2024');
    const about = aboutFrom(planted);
    const text = reportText({ ...about, version: '0.1.0', browser: browserOf(MAC_CHROME) });

    expect(link).toBe(`${DASHBOARD}#/report?code=E304&site=another+site&step=form`);
    expect(about).toEqual({ code: 'E304', site: 'another site', step: 'form' });
    expect(text).toBe(
      [
        'Error code: E304',
        'Where: another site, filling the form',
        'fillfree: 0.1.0',
        'Browser: Chrome 150 on macOS',
      ].join('\n'),
    );
    for (const value of [
      'northwind',
      '4417702',
      'ola',
      'harbour',
      'Harbour Pilot',
      'night crossings',
      'Deck officer',
    ]) {
      expect(link.toLowerCase()).not.toContain(value.toLowerCase());
      expect(text.toLowerCase()).not.toContain(value.toLowerCase());
    }
    expect(aboutOf(`${DASHBOARD}#/report?site=careers.northwind-ferries.example`)).toEqual({});
  });

  it('keeps from its address only a code, a site and a step fillfree gives', () => {
    expect(aboutOf(reportAddress(DASHBOARD, { site: 'Greenhouse', step: 'queue' }))).toEqual({
      site: 'Greenhouse',
      step: 'queue',
    });
    expect(aboutOf(reportAddress(DASHBOARD))).toEqual({});
    for (const code of ['E10', 'E1044', 'X104', 'e104', ' E104']) {
      expect(aboutOf(`${DASHBOARD}#/report?code=${encodeURIComponent(code)}`)).toEqual({});
    }
    expect(aboutOf(`${DASHBOARD}#/report?step=constructor&site=Workable`)).toEqual({});
  });

  it('says the browser and its system from the user agent', () => {
    expect(
      [
        MAC_CHROME,
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0',
        'Mozilla/5.0 (X11; Linux x86_64; rv:148.0) Gecko/20100101 Firefox/148.0',
        'Mozilla/5.0 (X11; CrOS x86_64 16002.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
        // Chrome without a window, as tests run it.
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/150.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        'SomethingElse/1.0',
      ].map(browserOf),
    ).toEqual([
      'Chrome 150 on macOS',
      'Edge 150 on Windows',
      'Firefox 148 on Linux',
      'Chrome 150 on ChromeOS',
      'Chrome 150 on Linux',
      'macOS',
      undefined,
    ]);
  });

  it('is a line a field it knows, from Settings with no code, and keeps the note to its most', () => {
    expect(reportText({ step: 'settings', version: '0.1.0', note: '  ' })).toBe(
      ['Where: Settings', 'fillfree: 0.1.0'].join('\n'),
    );
    const long = reportText({ version: '0.1.0', note: `  ${'a'.repeat(NOTE_MOST + 50)}  ` });
    expect(long).toBe(['fillfree: 0.1.0', `Note: ${'a'.repeat(NOTE_MOST)}`].join('\n'));
  });

  it('goes as an email and as an issue, each holding the report as it’s shown', () => {
    const report: Report = {
      code: 'E212',
      site: 'Lever',
      step: 'form',
      version: '0.1.0',
      browser: 'Firefox 148 on Linux',
      note: 'It said my AI was busy & stopped, twice: 50% of the time?',
    };
    const email = new URL(emailLink(report));
    const issue = new URL(issueLink(report));

    expect(`${email.protocol}${email.pathname}`).toBe('mailto:hello@fillfree.app');
    expect(email.searchParams.get('subject')).toBe('fillfree problem E212');
    expect(email.searchParams.get('body')).toBe(reportText(report));
    // Spaces as "%20": an email app reads a "+" as itself.
    expect(emailLink(report)).not.toContain('+');
    expect(`${issue.origin}${issue.pathname}`).toBe(
      'https://github.com/TropicolX/fillfree/issues/new',
    );
    expect(Object.fromEntries(issue.searchParams)).toEqual({
      template: 'bug-report.yml',
      title: 'fillfree problem E212',
      version: '0.1.0',
      browser: 'Firefox 148 on Linux',
      site: 'Lever',
      step: 'filling the form',
      code: 'E212',
      note: 'It said my AI was busy & stopped, twice: 50% of the time?',
    });
    expect(Object.fromEntries(new URL(issueLink({ version: '0.1.0' })).searchParams)).toEqual({
      template: 'bug-report.yml',
      title: 'fillfree problem',
      version: '0.1.0',
    });
  });

  it('keeps a note to its most by characters, never half of an emoji', () => {
    // The thousandth character is an emoji: two UTF-16 units, the second past the most.
    const report: Report = { version: '0.1.0', note: `${'a'.repeat(NOTE_MOST - 1)}🚢 and more` };
    const kept = `${'a'.repeat(NOTE_MOST - 1)}🚢`;

    expect(reportText(report)).toBe(['fillfree: 0.1.0', `Note: ${kept}`].join('\n'));
    expect(new URL(emailLink(report)).searchParams.get('body')).toBe(reportText(report));
    expect(new URL(issueLink(report)).searchParams.get('note')).toBe(kept);
  });
});
