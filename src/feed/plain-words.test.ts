import { describe, expect, it } from 'vitest';
import { inCharacters, plainWords } from './plain-words';

describe('words with their entities', () => {
  it.each([
    ['R&amp;D &lt;b&gt;, &AMP;&nbsp;&quot;C&quot;', 'R&D <b>, & "C"'],
    ['F&uuml;r &Uuml;bersee', 'Für Übersee'],
    ['int&eacute;rim, &agrave; Orl&eacute;ans', 'intérim, à Orléans'],
    ['V&aring;r k&ouml;k, &oslash;st, gro&szlig;', 'Vår kök, øst, groß'],
    ['&Oslash;stkyst &AElig;gir', 'Østkyst Ægir'],
    [
      'Fran&ccedil;ois, Espa&ntilde;a, R&ecirc;ve, &Scaron;ibenik',
      'François, España, Rêve, Šibenik',
    ],
    ['&ldquo;Cook&rdquo; &ndash; it&rsquo;s here&hellip;', '“Cook” – it’s here…'],
    ['&lsquo;N&aelig;r&rsquo; &mdash; it&apos;s', "‘Nær’ \u2014 it's"],
    ['Pilots &middot; Ystad &bull; Now', 'Pilots · Ystad • Now'],
    ['&laquo;Kelp&reg;&raquo; &rarr; &euro;20 &times; 3', '«Kelp®» → €20 × 3'],
    ['&minus;5&deg;, &copy; Tide&trade;', '−5°, © Tide™'],
    ['Last&shy;b&aring;t', 'Last\u00adbåt'],
    ['&#70;jord &#x4B;elp', 'Fjord Kelp'],
    // By the numbers they have on Windows, from the first of those to the last.
    ['Pilot&#146;s &#x96; &#128;20, &#x9F;', 'Pilot’s – €20, Ÿ'],
    ['&#126;&#160;&#246;&#255;&#256;&#8211;', '~\u00a0öÿĀ–'],
    // Not twice, nor what's no entity.
    [
      '&amp;lt; &unknown; &xuml &constructor; &#1114112;',
      '&lt; &unknown; &xuml &constructor; &#1114112;',
    ],
  ])('reads %s', (written, read) => {
    expect(inCharacters(written)).toBe(read);
  });

  it('has them without their tags, on one line', () => {
    expect(plainWords('<p>F&uuml;r\n<b>K&ouml;che</b></p>')).toBe('Für Köche');
  });

  it('keeps a sign that starts no tag, and takes no longer for a page of them', () => {
    expect(plainWords('<b>Pilots</b> under 5 < 10 m')).toBe('Pilots under 5 < 10 m');
    const began = performance.now();
    plainWords('<'.repeat(300_000));
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
