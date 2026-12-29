import { describe, expect, it } from 'vitest';
import { type FeedBoard, isSameEmployer } from './employer-board';

describe('whether two are one employer', () => {
  const on = (board: FeedBoard, name: string) => ({ board, name, company: name });

  it('goes by the board and the name there', () => {
    expect(isSameEmployer(on('lever', 'kelpline'), on('lever', 'kelpline'))).toBe(true);
    expect(isSameEmployer(on('lever', 'kelpline'), on('ashby', 'kelpline'))).toBe(false);
    expect(isSameEmployer(on('ashby', 'kelpline'), on('ashby', 'kelpline-ports'))).toBe(false);
  });

  it.each([
    ['ashby', true],
    ['greenhouse', true],
    ['lever', false],
    ['workable', false],
  ] as const)('minds its capitals only where the board does: on %s it’s %s', (board, isSame) => {
    expect(isSameEmployer(on(board, 'KelpLine'), on(board, 'kelpline'))).toBe(isSame);
    expect(isSameEmployer(on(board, 'kelpline'), on(board, 'KelpLine'))).toBe(isSame);
  });
});
