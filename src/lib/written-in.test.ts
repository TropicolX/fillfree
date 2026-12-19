import { afterEach, describe, expect, it, vi } from 'vitest';
import { shortDay } from '../app/short-day';
import { feedFromWords } from '../app/feed/empty-words';
import { figure, writtenIn } from './written-in';

/* The English fillfree writes its days, times and counts in, whatever the browser's language. */

const browserIn = (...languages: string[]) => {
  vi.stubGlobal('navigator', { languages, language: languages[0] ?? '' });
};

const DEC_10 = new Date(2026, 11, 10, 12).getTime();

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the English fillfree writes in', () => {
  it('is the browser’s own English where it lists one, first one first', () => {
    browserIn('en-US');
    expect(writtenIn()).toBe('en-US');
    browserIn('de-DE', 'en-IN', 'en-GB');
    expect(writtenIn()).toBe('en-IN');
    browserIn('en');
    expect(writtenIn()).toBe('en');
  });

  it('is British English where the browser lists no English', () => {
    browserIn('de-DE', 'fr');
    expect(writtenIn()).toBe('en-GB');
    browserIn('english-but-not-a-tag');
    expect(writtenIn()).toBe('en-GB');
    browserIn();
    expect(writtenIn()).toBe('en-GB');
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
});
