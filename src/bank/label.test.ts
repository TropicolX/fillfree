import { describe, expect, it } from 'vitest';
import { BankEntry } from './entry';
import { asName, labelOf } from './label';

/* An entry's label, from a made-up deck officer's words. */

describe('words as an entry’s label', () => {
  it('are as they are where they fit, trimmed', () => {
    expect(labelOf('  Crossed in fog with two engines down ')).toBe(
      'Crossed in fog with two engines down',
    );
    const fits = `I ran the night crossing ${'and the day one '.repeat(5)}`.trim().slice(0, 120);
    expect(labelOf(fits)).toBe(fits);
  });

  it('are cut at a word with "…" where they’re longer, so the bank keeps them', () => {
    const long = `I ran the night crossing ${'and the day one '.repeat(8)}for a whole year`;
    const label = labelOf(long);
    expect(label).toBe(`I ran the night crossing ${'and the day one '.repeat(5)}and the day…`);
    expect(label.length).toBeLessThanOrEqual(120);
    expect(() =>
      BankEntry.parse({
        id: 's1',
        createdAt: 1,
        updatedAt: 1,
        profileId: null,
        shelf: 'stories',
        label,
      }),
    ).not.toThrow();
  });

  it('are shown as a name, starting with a capital, but a word with a capital of its own is left', () => {
    expect(asName('moved the passengers up in ten minutes')).toBe(
      'Moved the passengers up in ten minutes',
    );
    expect(asName('élan on the night shift')).toBe('Élan on the night shift');
    expect(asName('iPhone rota shipped')).toBe('iPhone rota shipped');
    expect(asName('Crossed in fog')).toBe('Crossed in fog');
    expect(asName('40 people brought in')).toBe('40 people brought in');
  });
});
