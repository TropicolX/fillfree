import { describe, expect, it } from 'vitest';
import { allowanceWords, type NamedAllowance } from './allowance-words';

/* What's left of today's free allowance, as the line beside "Start applying" says it. */

const free = (left: number, limit = 50): NamedAllowance => ({
  id: 'openrouter-free',
  name: 'the free AI with OpenRouter',
  used: limit - left,
  limit,
  left,
});
const gemini = (used: number, limit?: number): NamedAllowance => ({
  id: 'google',
  name: 'your Gemini key',
  used,
  ...(limit === undefined ? {} : { limit, left: Math.max(0, limit - used) }),
});

describe('the line beside “Start applying”', () => {
  it('says how many of the applications up next what’s left covers, from what they’ve taken', () => {
    // 25 left at 10 an application: about 2 of the 3.
    expect(allowanceWords({ allowances: [free(25)], average: 10 }, 3)).toBe(
      '25 requests left on your free AIs today, enough for about 2 of the 3 up next.',
    );
    // Every free AI's left counts: 25 and 210 at 10 an application covers all 6.
    expect(allowanceWords({ allowances: [free(25), gemini(40, 250)], average: 10 }, 6)).toBe(
      '235 requests left on your free AIs today, enough for all 6 up next.',
    );
    expect(allowanceWords({ allowances: [free(12)], average: 10 }, 1)).toBe(
      '12 requests left on your free AIs today, enough for the one up next.',
    );
    expect(allowanceWords({ allowances: [free(4)], average: 10 }, 3)).toBe(
      '4 requests left on your free AIs today, likely not enough for one application.',
    );
  });

  it('says only what’s left where no application has been worked on yet, so there’s no average', () => {
    expect(allowanceWords({ allowances: [free(1)] }, 3)).toBe(
      '1 request left on your free AIs today.',
    );
  });

  it('says plainly where a limit isn’t known yet, with today’s count and no estimate', () => {
    expect(allowanceWords({ allowances: [gemini(3)], average: 10 }, 3)).toBe(
      'Your Gemini key’s daily limit isn’t known yet: 3 requests today.',
    );
    expect(allowanceWords({ allowances: [free(25), gemini(1)], average: 10 }, 3)).toBe(
      '25 requests left on your free AIs today, enough for about 2 of the 3 up next. ' +
        'Your Gemini key’s daily limit isn’t known yet: 1 request today.',
    );
  });

  it('says when every free AI’s allowance is used up, and nothing where none is connected', () => {
    expect(allowanceWords({ allowances: [free(0), gemini(250, 250)], average: 10 }, 3)).toBe(
      'Your free AIs have used up today’s allowance.',
    );
    expect(allowanceWords({ allowances: [], average: 10 }, 3)).toBeUndefined();
  });
});
