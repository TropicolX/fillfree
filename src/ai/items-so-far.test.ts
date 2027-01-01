import { describe, expect, it } from 'vitest';
import { itemsSoFar } from './items-so-far';

/* A list's items read while the JSON that holds it is still being typed (SPEC 4.14). */

describe('the items typed so far', () => {
  const WHOLE = JSON.stringify({
    fits: true,
    versions: [
      { says: 'It "sailed }" at [six\\' },
      { says: 'Late', from: [1, { of: 2 }] },
      { says: '' },
    ],
    after: [{ says: 'not one of them' }],
  });
  const { versions } = JSON.parse(WHOLE) as { versions: unknown[] };

  it('are each whole one, however much of the rest there is', () => {
    const ends = versions.map(
      (_, at) => WHOLE.indexOf(JSON.stringify(versions[at])) + JSON.stringify(versions[at]).length,
    );
    for (let length = 0; length <= WHOLE.length; length += 1) {
      const typed = WHOLE.slice(0, length);
      expect(itemsSoFar(typed, 'versions'), typed).toEqual(
        versions.slice(0, ends.filter((end) => end <= length).length),
      );
    }
  });

  it('are read however the JSON is laid out', () => {
    const laidOut = JSON.stringify(JSON.parse(WHOLE), null, 2);
    expect(itemsSoFar(laidOut, 'versions')).toEqual(versions);
    expect(itemsSoFar('{ "versions" : [ {} ] }', 'versions')).toEqual([{}]);
    expect(itemsSoFar('{ "versions" : [ ] }', 'versions')).toEqual([]);
  });

  it('end before one that isn’t JSON', () => {
    for (const bad of ['{"says":"Late",}', '{"says":"La\nte"}', '{"says":"Late"]'])
      expect(itemsSoFar(`{"versions":[{"says":"On time"},${bad},{}]}`, 'versions'), bad).toEqual([
        { says: 'On time' },
      ]);
  });

  it('are none where there’s no such list, or it’s only spoken of', () => {
    expect(itemsSoFar('', 'versions')).toEqual([]);
    expect(itemsSoFar('{"drafts":[{"says":"Late"}]}', 'versions')).toEqual([]);
    const spokenOf = JSON.stringify({ note: '"versions":[{"says":"Late"}]' });
    expect(itemsSoFar(spokenOf, 'versions')).toEqual([]);
  });
});
