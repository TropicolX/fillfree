import { describe, expect, it } from 'vitest';
import { preview } from './preview';

describe("a long text's start, for a row", () => {
  it('keeps a text of 240 characters or fewer whole', () => {
    const text = 'a'.repeat(240);
    expect(preview(text)).toBe(text);
  });

  it('ends a longer one on a whole word, without the punctuation before the cut', () => {
    const text = `${'word '.repeat(46)}I know TypeScript, Node.js, Python and Go.`;
    const shown = preview(text);
    expect(shown.length).toBeLessThanOrEqual(241);
    expect(shown).toMatch(/ (I|know|TypeScript)…$/);
    expect(shown).not.toMatch(/[,\s]…$/);
  });

  it('cuts a text with no space in its first 240 characters where it must', () => {
    expect(preview('x'.repeat(300))).toBe(`${'x'.repeat(240)}…`);
  });
});
