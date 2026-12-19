import { afterEach, describe, expect, it, vi } from 'vitest';
import { clockTime } from '../app/clock';
import { shortDay } from '../app/short-day';
import { feedFromWords } from '../app/feed/empty-words';
import { figure, writtenIn } from './written-in';

/* The English fillfree writes its days, times and counts in, whatever the browser's language. */

const browserIn = (...languages: string[]) => {
  vi.stubGlobal('navigator', { languages, language: languages[0] ?? '' });
};

const DEC_10 = new Date(2026, 11, 10, 12).getTime();
const AFTER_TWO = new Date(2026, 11, 10, 14, 4);

/** The English of `writtenIn`, without the clock it carries. */
const english = () => new Intl.Locale(writtenIn()).baseName;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the English fillfree writes in', () => {
  it('is the browser’s own English where it lists one, first one first', () => {
    browserIn('en-US');
    expect(english()).toBe('en-US');
    browserIn('de-DE', 'en-IN', 'en-GB');
    expect(english()).toBe('en-IN');
    browserIn('en');
    expect(english()).toBe('en');
  });

  it('is British English where the browser lists no English', () => {
    browserIn('de-DE', 'fr');
    expect(english()).toBe('en-GB');
    browserIn('english-but-not-a-tag');
    expect(english()).toBe('en-GB');
    browserIn();
    expect(english()).toBe('en-GB');
  });

  it('writes a count and a day in it, not in German', () => {
    browserIn('de-DE');
    expect(figure(2000)).toBe('2,000');
    expect(shortDay(DEC_10, DEC_10)).toBe('10\u00a0Dec');
    expect(feedFromWords(2000)).toBe(
      'From 2,000 employers’ job boards, Hacker News and Remote OK.',
    );
    // An English the browser lists is kept: India's groups.
    browserIn('de-DE', 'en-IN');
    expect(figure(200000)).toBe('2,00,000');
  });

  it('keeps the clock of the browser’s own language', () => {
    // A German browser that also lists American English keeps its 24 hours.
    browserIn('de-DE', 'de', 'en-US', 'en');
    expect(clockTime(AFTER_TWO)).toBe('14:04');
    browserIn('fr-FR');
    expect(clockTime(AFTER_TWO)).toBe('14:04');
    browserIn('en-US');
    expect(clockTime(AFTER_TWO)).toMatch(/^2:04\sPM$/u);
    // A language Intl can't read leaves the English's own clock.
    browserIn('english-but-not-a-tag');
    expect(clockTime(AFTER_TWO)).toBe('14:04');
  });
});
