import { describe, expect, it } from 'vitest';
import { stacked } from './pill-choices';

describe('pill answers', () => {
  it('go two to a row when every choice is short, and one a row when any is long', () => {
    const start = ['Right away', 'In two weeks', 'In a month', 'Pick a date'];
    const work = ['Yes', 'Yes, but I’ll need sponsorship later', 'Only with sponsorship'];
    const pills = (words: string[]) => words.map((each) => ({ id: each, words: each }));

    expect(stacked(pills(start))).toBe(false);
    expect(stacked(pills(work))).toBe(true);
  });
});
