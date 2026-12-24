import { describe, expect, it } from 'vitest';
import {
  hrefOf,
  openOf,
  partOf,
  queryOf,
  RAIL,
  routeOf,
  ROUTES,
  SETTINGS_PARTS,
  settingsAt,
  settingsPartOf,
} from './router';

describe('the dashboard router', () => {
  it('reads the page from the address, and goes back the same way', () => {
    for (const route of ROUTES) expect(routeOf(hrefOf(route))).toBe(route);
  });

  it.each(['', '#', '#/', '#/nowhere', '#main', '#/nowhere/extra'])(
    'opens the jobs page for %j',
    (hash) => {
      expect(routeOf(hash)).toBe('jobs');
    },
  );

  it('reads what’s open on a page from the address, and goes back the same way', () => {
    const href = hrefOf('stories', 'a story/with odd%parts');
    expect(href).toBe('#/stories/a%20story%2Fwith%20odd%25parts');
    expect(routeOf(href)).toBe('stories');
    expect(openOf(href)).toBe('a story/with odd%parts');
    expect(routeOf('#/stories/0b6f')).toBe('stories');
    expect(openOf('#/stories/0b6f')).toBe('0b6f');
  });

  it('reads a part of what’s open from the address, and goes back the same way', () => {
    const href = hrefOf('documents', 'job/1', 'letter');
    expect([routeOf(href), openOf(href), partOf(href)]).toEqual(['documents', 'job/1', 'letter']);
    expect(partOf('#/documents/job-1/letter?from=jobs')).toBe('letter');
    for (const hash of ['#/documents', '#/documents/job-1', '#/documents//letter', '#/a/b/']) {
      expect(partOf(hash)).toBeUndefined();
    }
  });

  it('has each part of Settings at an address of its own, the first at Settings’ own', () => {
    for (const part of SETTINGS_PARTS) {
      const href = settingsAt(part);
      expect([routeOf(href), settingsPartOf(openOf(href))]).toEqual(['settings', part]);
    }
    expect(settingsAt('ai')).toBe('#/settings');
    // One there isn't opens the first.
    expect(settingsPartOf('nowhere')).toBe('ai');

    const feed = settingsAt('jobs', 'feed');
    expect(feed).toBe('#/settings/jobs?focus=feed');
    expect([settingsPartOf(openOf(feed)), queryOf(feed).get('focus')]).toEqual(['jobs', 'feed']);
  });

  it('opens the report off the rail, and reads what its address asks after the “?”', () => {
    expect(RAIL).not.toContain('report');
    expect(routeOf('#/report')).toBe('report');
    expect(routeOf('#/report?code=E104&site=Greenhouse&step=form')).toBe('report');
    expect(Object.fromEntries(queryOf('#/report?code=E104&site=Greenhouse&step=form'))).toEqual({
      code: 'E104',
      site: 'Greenhouse',
      step: 'form',
    });
    expect(queryOf('#/report').toString()).toBe('');
    expect(queryOf('').toString()).toBe('');
    expect(openOf('#/stories/0b6f?from=report')).toBe('0b6f');
  });

  it.each(['#/stories', '#/stories/', '#/stories/%E0%A4%A', ''])(
    'has nothing open for %j',
    (hash) => {
      expect(openOf(hash)).toBeUndefined();
    },
  );
});
