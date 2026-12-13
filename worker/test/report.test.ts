import { describe, expect, it } from 'vitest';
import { mostFor } from '../src/names';
import { MOST_NAMES, readReport } from '../src/report';

/* A report as an install sends it, read: what's taken, what's dropped, and what's refused. */

const report = (counts: Record<string, unknown>, fields: Record<string, unknown> = {}) => ({
  version: '1.4.0',
  browser: 'chrome',
  os: 'mac',
  counts,
  ...fields,
});

describe('a report', () => {
  it('is read with each name it counts and the number it adds', () => {
    expect(
      readReport(
        report({
          'setup reached: welcome': 1,
          'fills started: Greenhouse': 3,
          'fields filled: Greenhouse': 41,
          'error E301 on another site': 2,
          'error E227': 1,
        }),
      ),
    ).toEqual({
      report: {
        version: '1.4.0',
        browser: 'chrome',
        os: 'mac',
        counts: new Map([
          ['setup reached: welcome', 1],
          ['fills started: Greenhouse', 3],
          ['fields filled: Greenhouse', 41],
          ['error E301 on another site', 2],
          ['error E227', 1],
        ]),
      },
      dropped: 0,
    });
  });

  it('drops a name it doesn’t take and keeps the rest, and leaves out a count of 0', () => {
    expect(
      readReport(
        report({
          'fills started: Lever': 2,
          'fills started: Teamtailor': 4,
          'error E301 on Teamtailor': 1,
          'error 301': 1,
          reports: 1,
          'version: 9.9.9': 1,
          'fills finished: Lever': 0,
        }),
      ),
    ).toEqual({
      report: expect.objectContaining({ counts: new Map([['fills started: Lever', 2]]) }),
      dropped: 5,
    });
  });

  it('takes a count at its name’s cap', () => {
    const counts = {
      'setup finished: ai': 1,
      'applications sent': 500,
      offers: 100,
      'fills finished: Ashby': 1_000,
      'fields left: Workday': 50_000,
      'error E512 on LinkedIn': 1_000,
    };
    const read = readReport(report(counts));
    expect('report' in read && Object.fromEntries(read.report.counts)).toEqual(counts);
  });

  it.each([
    ['not an object', ['fills started: Greenhouse']],
    ['an array', [[]]],
    ['null', [null]],
    ['a field missing', [{ version: '1.4.0', browser: 'chrome', counts: {} }]],
    ['a field it doesn’t have', [report({}, { install: 'a1b2' })]],
    ['a version that isn’t three numbers', [report({}, { version: '1.4' })]],
    ['a version with words in it', [report({}, { version: '1.4.0-beta' })]],
    ['a browser it doesn’t know', [report({}, { browser: 'safari' })]],
    ['an OS it doesn’t know', [report({}, { os: 'macOS 15.2' })]],
    // An array's indexes would otherwise read as names it drops.
    ['counts that are a list', [report({}, { counts: [1, 2] })]],
    ['a count that’s a word', [report({ offers: '1' })]],
    ['a count below 0', [report({ offers: -1 })]],
    ['a count that isn’t whole', [report({ offers: 1.5 })]],
    ['a count too large to be exact', [report({ 'error E101': 2 ** 53 })]],
  ])('is refused when it’s %s', (_, [value]) => {
    expect(readReport(value)).toEqual({ refused: expect.any(String) });
  });

  it.each([
    ['setup reached: resume', 2],
    ['resume read', 2],
    ['AI connected: gemini', 2],
    ['applications sent', 501],
    ['interviews', 101],
    ['fills started: Workday', 1_001],
    ['fields filled: LinkedIn', 50_001],
    ['error E403', 1_001],
    ['error E403 on Lever', 1_001],
  ])('is refused when it adds past the cap on “%s”', (name, n) => {
    expect(readReport(report({ offers: 1, [name]: n }))).toEqual({
      refused: `A report adds at most ${String(n - 1)} to “${name}”.`,
    });
  });

  it(`is refused with more than ${String(MOST_NAMES)} names, even ones it would drop`, () => {
    const names = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`name ${String(i)}`, 1]));
    expect('report' in readReport(report(names(MOST_NAMES)))).toBe(true);
    expect(readReport(report(names(MOST_NAMES + 1)))).toEqual({ refused: expect.any(String) });
  });
});

describe('the names taken', () => {
  it('are setup’s, the AI kinds’, the sites’ and the errors’, and only those', () => {
    expect(mostFor('setup reached: practice-done')).toBe(1);
    expect(mostFor('AI connected: chrome-ai')).toBe(1);
    expect(mostFor('fields left: another site')).toBe(50_000);
    expect(mostFor('error E999 on Ashby')).toBe(1_000);
    for (const name of [
      'setup reached: elsewhere',
      'AI connected: copilot',
      'fills started: another',
      'error E99',
      'error E1000',
      'error E301 on',
      'error e301',
      'reports',
      'browser: chrome',
    ]) {
      expect(mostFor(name), name).toBeUndefined();
    }
  });
});
