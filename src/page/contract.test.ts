import { describe, expect, it } from 'vitest';
import type { Fit } from '../engine/fit';
import { PageContract } from './contract';
import type { FillResult } from './fill/basics';

/* What the side panel asks a page to fill, and what the page says of it, as it arrives. */

const { request, response } = PageContract.fillField;

describe('a school asked for in a list', () => {
  it.each<Fit>([
    { kind: 'text', text: 'Saltmarsh University', sure: true, school: true },
    {
      kind: 'option',
      option: { label: 'Other', value: 'other', chosen: false },
      sure: false,
      other: true,
    },
  ])('arrives at the page as one: %o', (fit) => {
    expect(request.parse({ id: 'e1', fit })).toEqual({ id: 'e1', fit });
  });

  it('is said to be missing from the list, on the way back', () => {
    const result: FillResult = { done: true, value: 'Other', other: true };
    expect(response.parse(result)).toEqual(result);
  });
});
