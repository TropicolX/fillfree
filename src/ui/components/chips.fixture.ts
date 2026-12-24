/*
 * Chips in even columns (DESIGN 6, "Chips in even columns"): every chip as wide as the next, each
 * column's edges in line, the first and last on the edges of the chips' box.
 */
import { expect } from 'vitest';

/** That `chips` stand `columns` to a row, all one width, from edge to edge of their box. */
export function expectColumns(chips: Element, columns: number): void {
  const { left, right } = chips.getBoundingClientRect();
  const boxes = [...chips.children].map((chip) => chip.getBoundingClientRect());
  const rows = Map.groupBy(boxes, ({ top }) => Math.round(top));
  if (rows.size < 2) throw new Error('The chips are on one row.');
  const [first = []] = rows.values();
  expect(first).toHaveLength(columns);
  expect((first[0]?.left ?? 0) - left).toBeCloseTo(0, 0);
  expect(right - (first.at(-1)?.right ?? 0)).toBeCloseTo(0, 0);
  // The last row may be short; what it has is under the columns over it.
  for (const row of rows.values()) {
    for (const [column, box] of row.entries()) {
      expect(box.left).toBeCloseTo(first[column]?.left ?? 0, 0);
      expect(box.width).toBeCloseTo(first[column]?.width ?? 0, 0);
    }
  }
}
