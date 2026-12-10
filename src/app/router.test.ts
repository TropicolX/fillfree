import { describe, expect, it } from 'vitest';
import { hrefOf, openOf, queryOf, RAIL, routeOf, ROUTES } from './router';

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
