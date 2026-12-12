import { describe, expect, it } from 'vitest';
import { noDearer, type Offer } from './offer';

const SHOWN: Offer = {
  id: 'anthropic',
  ref: { kind: 'anthropic' },
  account: 'Anthropic',
  free: false,
  price: 0.0061,
};

describe('an offer no dearer than the one shown', () => {
  it('is one whose price is said no higher, to the same connection, free as shown', () => {
    // Shown as "about 0.7¢": a little more or less is said the same, or lower.
    for (const price of [0.0061, 0.0069, 0.004]) {
      expect(noDearer({ ...SHOWN, price }, SHOWN)).toBe(true);
    }
    expect(noDearer({ ...SHOWN, price: 0.00701 }, SHOWN)).toBe(false);
    expect(noDearer({ ...SHOWN, id: 'another' }, SHOWN)).toBe(false);
    expect(noDearer({ ...SHOWN, free: true }, SHOWN)).toBe(false);
  });

  it('is one with no price where the one shown had none, and no other', () => {
    const { price: _price, ...unpriced } = SHOWN;
    expect(noDearer(unpriced, unpriced)).toBe(true);
    expect(noDearer(SHOWN, unpriced)).toBe(false);
    expect(noDearer(unpriced, SHOWN)).toBe(false);
  });
});
