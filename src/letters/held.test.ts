import { describe, expect, it } from 'vitest';
import { asksOf } from '../jobs/fit/asks';
import { flagsIn, type Held, ofThemselves } from './held';

const HELD: Held = {
  ofThem: () => ({ said: ['Planned routes for 40 drivers'], unconfirmed: [] }),
  around: { said: ['Practice Studio runs 60 vans.'], unconfirmed: [] },
  terms:
    asksOf({ title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' }, [
      { headings: ['What you’ll bring'], lines: ['Route optimisation and Excel.'] },
    ])?.terms ?? [],
};

describe('a cover letter’s sentences held to what’s true (SPEC 2.4)', () => {
  it('tells a sentence where they speak of themselves from one about the job', () => {
    for (const theirs of [
      'I plan routes.',
      'I’ve planned routes.',
      'My rota works.',
      'We cut it by half.',
      'Our depots flooded.',
      'They asked me.',
    ]) {
      expect(ofThemselves(theirs)).toBe(true);
    }
    for (const not of [
      'Your team plans routes.',
      'The US depots run late.',
      'Practice Studio delivers groceries.',
      'It’s a role in Leeds.',
    ]) {
      expect(ofThemselves(not)).toBe(false);
    }
  });

  it('holds what they say of themselves to their truth, and the rest to the posting', () => {
    expect(flagsIn('Your fleet has 60 vans. I planned routes for 40 drivers.', HELD)).toEqual([]);
    // The posting's 60 never vouches for what they did.
    expect(flagsIn('Your fleet has 70 vans. I planned routes for 60 drivers.', HELD)).toEqual([
      { kind: 'figure', what: '70' },
      { kind: 'figure', what: '60' },
    ]);
  });

  it('counts a term the posting asks for only where they speak of themselves alone', () => {
    expect(flagsIn('Your route optimisation work is why I applied.', HELD)).toEqual([]);
    expect(
      flagsIn('I do route optimisation. I did route optimisation for 40 drivers.', HELD),
    ).toEqual([{ kind: 'unsaid', what: 'Route optimisation' }]);
  });

  it('flags no words of its own, as a letter’s prose round what they did is', () => {
    expect(
      flagsIn('I planned routes for 40 drivers and calmed every worried customer.', HELD),
    ).toEqual([]);
  });
});
