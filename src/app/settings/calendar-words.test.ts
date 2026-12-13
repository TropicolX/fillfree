import { describe, expect, it } from 'vitest';
import { readWords } from './calendar-words';

const NOW = Date.UTC(2026, 11, 10, 9);
const MINUTE = 60_000;

describe('when a calendar was last read, as its row says it', () => {
  it('counts minutes, then hours, then days', () => {
    expect(readWords(NOW - 59_000, NOW)).toBe('Read just now');
    expect(readWords(NOW - MINUTE, NOW)).toBe('Read 1 minute ago');
    expect(readWords(NOW - 5 * MINUTE, NOW)).toBe('Read 5 minutes ago');
    expect(readWords(NOW - 60 * MINUTE, NOW)).toBe('Read 1 hour ago');
    expect(readWords(NOW - 23 * 60 * MINUTE, NOW)).toBe('Read 23 hours ago');
    expect(readWords(NOW - 3 * 24 * 60 * MINUTE, NOW)).toBe('Read 3 days ago');
  });

  it('says just now for a read the clock has not caught up with, and when none has been', () => {
    expect(readWords(NOW + 5_000, NOW)).toBe('Read just now');
    expect(readWords(undefined, NOW)).toBe('Not read yet');
  });
});
