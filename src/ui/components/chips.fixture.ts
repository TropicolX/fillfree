/*
 * Chips set as justified lines (DESIGN 6, "Chips that wrap"): every full row reaches both edges of
 * the chips' box, and the last row keeps its length.
 */
import { expect } from 'vitest';

/** The chips in their rows, top to bottom, each row left to right. */
function rowsOf(chips: Element): HTMLElement[][] {
  const rows = new Map<number, HTMLElement[]>();
  for (const chip of chips.children) {
    if (!(chip instanceof HTMLElement)) continue;
    const top = Math.round(chip.getBoundingClientRect().top);
    rows.set(top, [...(rows.get(top) ?? []), chip]);
  }
  return [...rows.entries()]
    .sort(([one], [two]) => one - two)
    .map(([, row]) => row.sort((one, two) => one.offsetLeft - two.offsetLeft));
}

/** How wide `chip` is with no room to grow into: its words and padding. */
function naturalWidth(chip: HTMLElement): number {
  chip.style.flexGrow = '0';
  const { width } = chip.getBoundingClientRect();
  chip.style.flexGrow = '';
  return width;
}

/** That `chips` wraps to two rows or more, each full row reaching both edges, the last not grown. */
export function expectJustified(chips: Element): void {
  const { left, right } = chips.getBoundingClientRect();
  const rows = rowsOf(chips);
  const last = rows.pop();
  if (last === undefined || rows.length === 0) throw new Error('The chips are on one row.');
  for (const row of rows) {
    const first = row[0];
    const end = row.at(-1);
    if (first === undefined || end === undefined) throw new Error('An empty row.');
    expect(first.getBoundingClientRect().left - left).toBeCloseTo(0, 0);
    expect(right - end.getBoundingClientRect().right).toBeCloseTo(0, 0);
  }
  for (const chip of last) {
    expect(chip.getBoundingClientRect().width, chip.textContent).toBeCloseTo(naturalWidth(chip), 0);
  }
}
