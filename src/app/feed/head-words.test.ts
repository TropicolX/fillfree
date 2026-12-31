import { describe, expect, it } from 'vitest';
import { noneWellWords } from './head-words';

/* Why none of the jobs read is on the Jobs head's highlighter, after where they're from. */

describe('the Jobs head’s sentence where none fits well', () => {
  it('says none fits the profile well yet, or that one doesn’t', () => {
    expect(noneWellWords(2070, 2070, 'your profile')).toBe('None fits your profile well yet.');
    expect(noneWellWords(1, 1, 'your Deck officer profile')).toBe(
      'It doesn’t fit your Deck officer profile well yet.',
    );
  });

  it('counts only those with a posting to read, where some have none', () => {
    expect(noneWellWords(2070, 1904, 'your profile', { locale: 'en-GB' })).toBe(
      'None of the 1,904 with a posting to read fits your profile well yet.',
    );
    expect(noneWellWords(3, 1, 'your profile')).toBe(
      'The one with a posting to read doesn’t fit your profile well yet.',
    );
  });

  it('says none is scored where none has a posting to read, or that one isn’t', () => {
    expect(noneWellWords(2, 0, 'your profile')).toBe(
      'None has a posting to read, so none is scored yet.',
    );
    expect(noneWellWords(1, 0, 'your profile')).toBe(
      'It has no posting to read, so it isn’t scored yet.',
    );
  });
});
