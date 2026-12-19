import { describe, expect, it } from 'vitest';
import { detailsIn } from './details';
import type { Proposed } from './proposed';

const row = (id: string, more: Partial<Proposed>): Proposed => ({
  id,
  asked: id,
  value: 'made up',
  from: 'profile',
  sure: true,
  ...more,
});

describe('your details', () => {
  it('names each contact detail once, in the form’s order, from the first one’s place', () => {
    const details = detailsIn([
      row('e1', { from: 'file' }),
      row('e2', { topic: 'full-name' }),
      row('e3', { topic: 'linkedin' }),
      row('e4', { topic: 'phone' }),
      row('e5', { topic: 'phone' }),
    ]);
    expect(details?.line).toBe('Full name, LinkedIn and phone, from your profile');
    expect(details?.at).toBe('e2');
    expect([...(details?.ids ?? [])]).toEqual(['e2', 'e3', 'e4', 'e5']);
  });

  it('leaves out a detail for review, a saved answer and anything but a contact detail', () => {
    const details = detailsIn([
      row('e1', { topic: 'email' }),
      row('e2', { topic: 'city', sure: false }),
      row('e3', { topic: 'phone', from: 'saved' }),
      row('e4', { topic: 'current-title' }),
      row('e5', { topic: 'address' }),
    ]);
    expect(details?.line).toBe('Email and address, from your profile');
  });

  it('folds nothing for one detail', () => {
    const one = [row('e1', { topic: 'email' }), row('e2', { from: 'kept' })];
    expect(detailsIn(one)).toBeUndefined();
  });
});
