import { describe, expect, it } from 'vitest';
import { readPosting } from './posting';

describe('readPosting', () => {
  it('reads a posting’s parts under their headings, one after another', () => {
    expect(
      readPosting([
        { markup: '<h2>The job</h2><p>Plan the <b>fleet</b>.</p><ul><li>Fuel</li></ul>' },
        { markup: '&lt;p&gt;Five years &amp;amp; more&lt;/p&gt;', escaped: true, under: ['You'] },
      ]),
    ).toEqual([
      { headings: ['The job'], lines: ['Plan the fleet.', 'Fuel'], items: [1] },
      { headings: ['You'], lines: ['Five years & more'] },
    ]);
  });

  it('leaves out what a page wouldn’t show, by its own styles and the page’s', () => {
    const markup =
      '<style>.no { display: none }</style><p class="no">One</p>' +
      '<p style="font-size: 0">Two</p><p>Three</p>';
    expect(readPosting([{ markup }])).toEqual([{ headings: [], lines: ['Three'] }]);
  });

  it('reads on the same from one window to the next', () => {
    const lines = Array.from({ length: 250 }, (_, at) => `Plan route ${String(at)}.`);
    const parts = lines.flatMap((line) => readPosting([{ markup: `<p>${line}</p>` }]));
    expect(parts.flatMap((part) => part.lines)).toEqual(lines);
  });

  it('leaves no page behind, whatever comes of it', () => {
    readPosting([{ markup: '<p>Plan the fleet.</p>' }]);
    expect(typeof DOMParser).toBe('undefined');
    expect(() => readPosting([{ markup: null as unknown as string, escaped: true }])).toThrow();
    expect(typeof DOMParser).toBe('undefined');
    expect(typeof Element).toBe('undefined');
  });
});
