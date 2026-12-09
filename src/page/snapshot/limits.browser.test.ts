import { afterEach, describe, expect, it } from 'vitest';
import { snapshotOf } from './fields';
import { ElementIds } from './ids';

/* How a box for words wants a date written, read from its placeholder on a real page. */

afterEach(() => {
  document.body.replaceChildren();
});

const limits = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return snapshotOf(root, new ElementIds()).map((field) => field.limits.format);
};

describe('a date’s format, from a placeholder', () => {
  it('is read where the placeholder says how a date is written', () => {
    expect(
      limits(`
        <label>From <input placeholder="MM/YYYY"></label>
        <label>Born <input placeholder="dd/mm/yyyy"></label>
        <label>Month <input placeholder="YYYY-MM"></label>`),
    ).toEqual(['MM/YYYY', 'DD/MM/YYYY', 'YYYY-MM']);
  });

  it('is none for a placeholder that says something else, or none', () => {
    expect(
      limits(`
        <label>City <input placeholder="Accra"></label>
        <label>Year <input placeholder="e.g. 2021"></label>
        <label>Notes <input></label>`),
    ).toEqual([undefined, undefined, undefined]);
  });
});
