import { describe, expect, it } from 'vitest';
import { codeIn, ERRORS, withCode } from './errors';

/* An error's words with its code, as a toast says them, and the code read back from them. */

describe('an error’s words with its code', () => {
  it('end with the code, which reads back from them', () => {
    const said = withCode(ERRORS.moveUnkept);
    expect(said.endsWith(`Code ${ERRORS.moveUnkept.code}.`)).toBe(true);
    expect(codeIn(said)).toBe(ERRORS.moveUnkept.code);
  });

  it('read back no code from words that say none, or don’t end with one', () => {
    expect(codeIn('Job saved.')).toBeUndefined();
    expect(codeIn(`${withCode(ERRORS.moveUnkept)} Then it was kept.`)).toBeUndefined();
  });
});
