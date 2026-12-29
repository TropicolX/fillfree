import { describe, expect, it } from 'vitest';
import { statesNamed, stateName } from '../bank/states';
import { plain } from '../engine/fit';
import { homeOf, isAlsoIn, TOWNS, townsOf } from './state-towns';

/* The large towns employers write with no state, and the state each is in. */

const states = Object.entries(TOWNS).flatMap(([country, its]) =>
  Object.keys(its).map((code) => ({ country, code })),
);

describe('the towns written with no state', () => {
  it('are each written as a place’s words are read, once in their country', () => {
    for (const country of Object.keys(TOWNS)) {
      const towns = states
        .filter((state) => state.country === country)
        .flatMap(({ code }) => townsOf(country, code));
      expect(
        towns.filter((town, at) => plain(town) !== town || towns.indexOf(town) !== at),
        country,
      ).toEqual([]);
    }
  });

  it('are under a state there is, by its code', () => {
    for (const state of states) {
      expect(statesNamed(stateName(state)), state.code).toEqual([state]);
    }
  });

  it('are each in their own state, in their own country alone', () => {
    expect(homeOf('US', 'boise')).toBe('ID');
    expect(homeOf('AU', 'hobart')).toBe('TAS');
    expect(townsOf('AU', 'TAS')).toContain('hobart');
    expect(homeOf('US', 'hobart')).toBeUndefined();
    expect(homeOf('SE', 'ystad')).toBeUndefined();
    expect(townsOf('US', 'TAS')).toEqual([]);
    expect(townsOf('SE', 'M')).toEqual([]);
  });

  it('say which are better known in another country, and in which', () => {
    expect(isAlsoIn('GB', 'london')).toBe(true);
    expect(isAlsoIn('US', 'london')).toBe(false);
    expect(isAlsoIn('SE', 'london')).toBe(false);
  });

  it('leave out one that’s in several, whose state isn’t known', () => {
    expect(homeOf('US', 'portland')).toBeUndefined();
    expect(homeOf('US', 'springfield')).toBeUndefined();
  });
});
