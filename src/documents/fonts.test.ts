import { describe, expect, it } from 'vitest';
import { lacks, piecesOf, setAs, stretchesOf, widthOf, type Face } from './fonts';
import { INTER } from './inter';
import { INTER_FOR_TESTS } from './inter.fixture';
import { SOURCE_SERIF } from './source-serif';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { SCRIPTS } from './typefaces';

const { regular, bold } = INTER_FOR_TESTS;

/** Each stretch as the group of scripts its file covers, and its text. */
const scriptsOf = (text: string) =>
  piecesOf(regular, text).map(({ file, text: part }) => [
    SCRIPTS[regular.files.indexOf(file)],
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

  it('draws a character none of the files has as the mark for a missing glyph, at its advance', () => {
    expect(stretchesOf(regular, setAs('\u0141ukasz re\u2011use'), 10)).toEqual([
      { x: 0, text: '\u0141ukasz re-use' },
    ]);
    const mark = regular.files[0]?.font.getGlyph(0).path.toSVG();
    const stretches = stretchesOf(regular, 'Ystad \u2605 pilot \u738B\u6E2F', 10);
    expect(stretches).toEqual([
      { x: 0, text: 'Ystad ' },
      { x: widthOf(regular, 'Ystad ', 10), text: '\u2605', mark, unitsPerEm: 2048 },
      { x: expect.any(Number) as number, text: ' pilot ' },
      { x: expect.any(Number) as number, text: '\u738B', mark, unitsPerEm: 2048 },
      { x: expect.any(Number) as number, text: '\u6E2F', mark, unitsPerEm: 2048 },
    ]);
    // Inter's mark is 1,344 units wide: the text after it starts that far on.
    const [, star, pilot, king, harbour] = stretches.map(({ x }) => x);
    expect([pilot, harbour].map((x, at) => (x ?? 0) - ([star, king][at] ?? 0))).toEqual([
      6.5625, 6.5625,
    ]);
    expect(king).toBeCloseTo((pilot ?? 0) + widthOf(regular, ' pilot ', 10), 9);
  });
});

describe('the typefaces documents are set in', () => {
  it('lists each typeface’s files in the order of its scripts, regular and bold', () => {
    for (const [name, files] of [
      ['inter', INTER],
      ['source-serif-4', SOURCE_SERIF],
    ] as const) {
      expect(files.regular.map((file) => file.split('/').pop())).toEqual(
        SCRIPTS.map((script) => `${name}-${script}-400-normal.woff`),
      );
      expect(files.bold.map((file) => file.split('/').pop())).toEqual(
        SCRIPTS.map((script) => `${name}-${script}-700-normal.woff`),
      );
    }
  });

  it('sets each character from the first of Source Serif’s files that has it, as Inter does', () => {
    const serif = SOURCE_SERIF_FOR_TESTS.regular;
    const text = 'Łukasz Nguyễn Αθήνα Москва';
    const scriptsIn = (face: Face) =>
      piecesOf(face, text).map(({ file, text: part }) => [SCRIPTS[face.files.indexOf(file)], part]);
    expect(scriptsIn(serif)).toEqual(scriptsIn(regular));
    expect(lacks(SOURCE_SERIF_FOR_TESTS.bold, text)).toEqual([]);
    // Source Serif 4 as Fontsource 5.3.2 ships it, kerned: a change to the files shows here.
    expect(widthOf(serif, 'AV', 11)).toBeLessThan(
      widthOf(serif, 'A', 11) + widthOf(serif, 'V', 11),
    );
    expect(widthOf(serif, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(175.417, 3);
    const bold = SOURCE_SERIF_FOR_TESTS.bold;
    expect(widthOf(bold, 'Linnea Haverkamp, harbour pilot', 11)).toBeCloseTo(181.082, 3);
  });
});
