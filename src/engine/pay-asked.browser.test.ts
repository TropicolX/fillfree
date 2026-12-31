import { describe, expect, it } from 'vitest';
import type { SalaryRange } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { takesRange } from './pay-asked';

/* What each browser knows of money: its names and signs aren't in fillfree. */

const POUNDS: SalaryRange = { currency: 'GBP', min: 45_000, max: 55_000, per: 'year' };
const takes = (label: string) => takesRange({ label, group: '', hint: '' } as Field, POUNDS);

describe('money in this browser', () => {
  it.each([
    'Desired salary',
    'Desired salary (£)',
    'Expected salary in British pounds',
    'Expected salary in GBP',
    // Firefox lists "XXX" too, for no currency.
    'Desired salary (XX,XXX)',
  ])('is the range’s: %s', (label) => {
    expect(takes(label)).toBe(true);
  });

  it.each(['($)', '(€)', '(₦)', '(zł)', 'in Canadian dollars', 'in Swiss francs', 'in CHF'])(
    'is another: %s',
    (words) => {
      expect(takes(`Expected salary ${words}`)).toBe(false);
    },
  );
});
