import { describe, expect, it } from 'vitest';
import { assertNever, invariant, InvariantError } from './invariant';

describe('invariant', () => {
  it('passes truthy values through', () => {
    expect(() => {
      invariant(1, 'never thrown');
    }).not.toThrow();
  });

  it.each([false, 0, '', null, undefined])('throws an InvariantError for %j', (value) => {
    expect(() => {
      invariant(value, 'profile is missing');
    }).toThrow(new InvariantError('profile is missing'));
  });
});

describe('assertNever', () => {
  it('names the unhandled value', () => {
    const stage = 'archived' as never;
    expect(() => assertNever(stage, 'stage')).toThrow('Unhandled stage: "archived"');
  });
});
