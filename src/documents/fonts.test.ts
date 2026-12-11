import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { faceOf, lacks, piecesOf, setAs, widthOf, type Face } from './fonts';
import { SCRIPTS } from './inter';

/** Inter's files of a weight, read from the package the extension ships them from. */
const inter = (weight: 400 | 700): Face =>
  faceOf(
    SCRIPTS.map((script) =>
      readFileSync(
        resolve(
          import.meta.dirname,
          '../../node_modules/@fontsource/inter/files',
          `inter-${script}-${String(weight)}-normal.woff`,
        ),
      ),
    ),
  );

const regular = inter(400);
const bold = inter(700);

/** Each stretch as the group of scripts its file covers, and its text. */
const scriptsOf = (text: string) =>
  piecesOf(regular, text).map(({ font, text: part }) => [
    SCRIPTS[regular.files.indexOf(font)],
    part,
  ]);

describe('the fonts documents are set in', () => {
  it('sets each character from the first of a face’s files that has it', () => {
    expect(scriptsOf('Łukasz Nguyễn Αθήνα')).toEqual([
      ['latin-ext', 'Ł'],
      ['latin', 'ukasz Nguy'],
      ['vietnamese', 'ễ'],
      ['latin', 'n '],
      ['greek', 'Αθήνα'],
    ]);
    expect(scriptsOf('Москва')).toEqual([['cyrillic', 'Москва']]);
  });

  it('measures text kerned, as the PDF sets it, in points at the size given', () => {
    // Kerned, "AV" is narrower than its two letters apart.
    expect(widthOf(regular, 'AV', 11)).toBeLessThan(
      widthOf(regular, 'A', 11) + widthOf(regular, 'V', 11),
    );
    // Inter as Fontsource 5.3.0 ships it: a change to the fonts or to how they're set shows here.
    expect(widthOf(regular, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(169.7266, 4);
    expect(widthOf(bold, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(175.4146, 4);
    expect(widthOf(regular, 'Linnea Haverkamp, harbour pilot', 22)).toBeCloseTo(2 * 169.7266, 3);
    expect(widthOf(regular, '', 11)).toBe(0);
  });

  it('sets text composed, ligatures as their letters, and nothing that prints nothing', () => {
    expect(setAs('\uFB01ne o\uFB03ce \uFB02oor')).toBe('fine office floor');
    expect(setAs('Nguye\u0302\u0303n')).toBe('Nguyễn');
    expect(setAs('harbour\u00ADpilot')).toBe('harbourpilot');
    expect(setAs('re\u200Buse\u200D\u2060 \u2764\uFE0F')).toBe('reuse \u2764');
  });

  it('sets a character no file has as one that reads the same, where there is one', () => {
    expect(piecesOf(regular, 're\u2011use 100\u202F\u20AC').map(({ text }) => text)).toEqual([
      're-use 100\u00A0\u20AC',
    ]);
    expect(widthOf(regular, 'pilot\u2010boat', 11)).toBe(widthOf(regular, 'pilot-boat', 11));
  });

  it('names each character none of a face’s files has, once', () => {
    expect(lacks(regular, setAs('Łukasz Nguyễn, Αθήνα, Москва: 1,234 € (2020–2024)'))).toEqual([]);
    expect(lacks(regular, 'Ystad 王 港 🙂 王')).toEqual(['王', '港', '🙂']);
    expect(lacks(regular, setAs('re\u2011use \u2764\uFE0F 100\u202F\u20AC \u2192'))).toEqual([
      '\u2764',
      '\u2192',
    ]);
  });
});
