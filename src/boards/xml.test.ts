import { describe, expect, it } from 'vitest';
import { allIn, readXml, saidIn } from './xml';

/* A board's answer in XML, read with no page's parser. */

describe('a file in XML', () => {
  it('is its outermost element, with what each holds and says', () => {
    const file = `<?xml version="1.0"?>
      <!DOCTYPE jobs>
      <jobs at="2027 > 2026" note='<b>'>
        <job><title> Harbour Pilot </title><place/></job>
        <job><title>Deck<!-- or <b>boat</b> -->hand</title></job>
      </jobs>`;
    const jobs = readXml(file);
    expect(jobs?.name).toBe('jobs');
    expect(allIn(jobs, 'job').map((job) => saidIn(job, 'title'))).toEqual([
      'Harbour Pilot',
      'Deckhand',
    ]);
    expect(allIn(allIn(jobs, 'job')[0], 'place')).toEqual([
      { name: 'place', holds: [], words: '' },
    ]);
  });

  it('says its words as they read, and leaves what’s given as it is alone', () => {
    const file =
      '<job><title>Mast &amp; Sail &#8211; Ystad</title>' +
      '<posting>&lt;p&gt;Fish &amp;amp; chips&lt;/p&gt;</posting>' +
      '<asks>At <![CDATA[<li>2 years &amp; a <b>ticket</b></li>]]> least</asks></job>';
    const job = readXml(file);
    expect(saidIn(job, 'title')).toBe('Mast & Sail – Ystad');
    expect(saidIn(job, 'posting')).toBe('<p>Fish &amp; chips</p>');
    expect(saidIn(job, 'asks')).toBe('At <li>2 years &amp; a <b>ticket</b></li> least');
  });

  it('names an element with no prefix, and finds only what one holds itself', () => {
    const job = readXml(
      '<job><part><name>Asks</name></part><x:name>Harbour Pilot</x:name><name>Another</name></job>',
    );
    expect(saidIn(job, 'name')).toBe('Harbour Pilot');
    expect(allIn(job, 'name')).toHaveLength(2);
    expect(saidIn(job, 'place')).toBe('');
    expect(allIn(undefined, 'name')).toEqual([]);
  });

  it.each([
    ['cut short', '<jobs><job><title>Harbour Pilot</title></job>'],
    ['cut short in a word', '<jobs><job><title>Harbour Pi'],
    ['closed out of turn', '<jobs><job></jobs></job>'],
    ['closed once too often', '<jobs></jobs></jobs>'],
    ['not one at all', 'Not Found'],
    ['empty', ''],
  ])('is nothing where it’s %s', (_, file) => {
    expect(readXml(file)).toBeUndefined();
  });
});
