import { describe, expect, it } from 'vitest';
import { pageNumbers, pageOf } from './pages';

describe('pageOf', () => {
  it('finds a page’s place in its list', () => {
    expect(pageOf(1, 60, 25)).toEqual({ page: 1, pages: 3, from: 0, to: 25 });
    expect(pageOf(2, 60, 25)).toEqual({ page: 2, pages: 3, from: 25, to: 50 });
    // The last has what's left.
    expect(pageOf(3, 60, 25)).toEqual({ page: 3, pages: 3, from: 50, to: 60 });
  });

  it('has no page more for a list that fills its last', () => {
    expect(pageOf(1, 25, 25).pages).toBe(1);
    expect(pageOf(1, 26, 25).pages).toBe(2);
  });

  it('gives the last for one past it, and the first where there’s nothing', () => {
    expect(pageOf(9, 60, 25).page).toBe(3);
    expect(pageOf(9, 0, 25)).toEqual({ page: 1, pages: 1, from: 0, to: 0 });
  });
});

describe('pageNumbers', () => {
  const row = (page: number, pages: number) =>
    pageNumbers(page, pages)
      .map((each) => (each === 'gap' ? '…' : String(each)))
      .join(' ');

  it('shows every page where they fit', () => {
    expect(row(1, 2)).toBe('1 2');
    expect(row(4, 7)).toBe('1 2 3 4 5 6 7');
  });

  it('shows the first and the last, and those nearest the one they’re on', () => {
    expect(row(1, 61)).toBe('1 2 3 4 5 … 61');
    expect(row(4, 61)).toBe('1 2 3 4 5 … 61');
    expect(row(5, 61)).toBe('1 … 4 5 6 … 61');
    expect(row(25, 61)).toBe('1 … 24 25 26 … 61');
    expect(row(57, 61)).toBe('1 … 56 57 58 … 61');
    expect(row(58, 61)).toBe('1 … 57 58 59 60 61');
    expect(row(61, 61)).toBe('1 … 57 58 59 60 61');
  });

  it('keeps to seven places, with the page they’re on in one, however many there are', () => {
    for (const pages of [8, 9, 10, 1792]) {
      for (let page = 1; page <= pages; page += 1) {
        const shown = pageNumbers(page, pages);
        expect(shown).toHaveLength(7);
        expect(shown).toContain(page);
        // A gap is never one page, which its own number would say as shortly.
        const last = shown.map((each, at) => (each === 'gap' ? Number(shown[at - 1]) : each));
        shown.forEach((each, at) => {
          if (each === 'gap') expect(Number(shown[at + 1]) - Number(last[at])).toBeGreaterThan(2);
        });
      }
    }
  });
});
