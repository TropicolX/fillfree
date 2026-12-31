import { describe, expect, it } from 'vitest';
import { textIn } from './page-letters';

/** Words in windows-1252 for these letters, a byte to each, which isn't UTF-8. */
const older = (words: string) => Uint8Array.from(words, (letter) => letter.charCodeAt(0));
const newer = (words: string) => new TextEncoder().encode(words);
const PAGE = '<p>Für Köche</p>';

describe('a page’s text', () => {
  it('is in the letters its answer says it’s in, whatever its own head does', () => {
    const page = `<meta charset="utf-8">${PAGE}`;
    expect(textIn(older(page), 'text/html; charset=ISO-8859-1')).toBe(page);
    expect(textIn(older(page), 'text/html; charset="iso-8859-1"')).toBe(page);
  });

  it.each([
    '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">',
    "<META charset='windows-1252'>",
    '<?xml version="1.0" encoding="windows-1252"?>',
    "<?xml version='1.0' encoding='windows-1252'?>",
  ])('is in those its own head says, where its answer says none: %s', (head) => {
    // One that says others than UTF-8 is believed, though the letters would do for that.
    expect(textIn(newer(`${head}ö`), 'text/html')).toBe(`${head}Ã¶`);
  });

  it('is in Japanese ones too', () => {
    const page = Uint8Array.of(0x8b, 0x81, 0x90, 0x6c);
    expect(textIn(page, 'text/html; charset=Shift_JIS')).toBe('求人');
  });

  it.each([null, 'text/html', 'text/html; charset=kelp-8'])(
    'is in UTF-8 where that’s nowhere to be seen, or are no letters: %s',
    (type) => {
      const page = `<script charset="windows-1252"></script>${PAGE}`;
      expect(textIn(newer(page), type)).toBe(page);
      expect(textIn(newer(`${' '.repeat(1024)}<meta charset="windows-1252">ö`), type)).toContain(
        'ö',
      );
    },
  );

  it('is in older ones where it says none, and most of its letters are broken in UTF-8', () => {
    expect(textIn(older(PAGE), 'text/html')).toBe(PAGE);
    // With one that would do for a letter in UTF-8
    expect(textIn(older('Für Köche Ã¶'), null)).toBe('Für Köche Ã¶');
  });

  it('is in UTF-8 still where a letter in it is broken, or cut off', () => {
    const [last = 0] = newer('ö');
    expect(textIn(Uint8Array.of(...newer(PAGE), last), null)).toBe(`${PAGE}\ufffd`);
    expect(textIn(Uint8Array.of(...newer('ö'), last), null)).toBe('ö\ufffd');
  });
});
