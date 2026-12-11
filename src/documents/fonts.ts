import fontkit, { type Font } from '@pdf-lib/fontkit';

/*
 * The fonts documents are set in, read with pdf-lib's own fontkit, so what's measured here is
 * what the PDF sets. A typeface's weight comes as several files, one for each group of scripts
 * (Latin, Latin Extended, Vietnamese, Greek, Cyrillic), and each character is set from the first
 * file that has it, or as a stand-in that reads the same where none has it.
 *
 * Widths are kerned: fontkit's layout advances, each pair's adjustment included. A PDF sets text
 * at these widths only when it's written with those adjustments (TJ); pdf-lib's `drawText` writes
 * it unkerned, each glyph at its full advance, so its lines come out wider than measured here.
 */

/** One of a typeface's files: the font read from it, and its bytes, which a PDF embeds. */
export interface FontFile {
  readonly font: Font;
  readonly bytes: Uint8Array;
}

/** One weight or style of a typeface: its files, in the order a character is looked for in them. */
export interface Face {
  readonly files: readonly FontFile[];
}

/** A stretch of text set from one of a face's files. */
export interface Piece {
  readonly file: FontFile;
  readonly text: string;
}

/** Reads a face from its files' bytes, in the order a character is looked for in them. */
export function faceOf(files: readonly Uint8Array[]): Face {
  return { files: files.map((bytes) => ({ font: fontkit.create(bytes), bytes })) };
}

/** Fetches a face's files, as the extension ships them, and reads it. */
export async function loadFace(addresses: readonly string[]): Promise<Face> {
  const files = await Promise.all(
    addresses.map(async (address) => {
      const answer = await fetch(address);
      if (!answer.ok) throw new Error(`A document font couldn’t be read: ${String(answer.status)}`);
      return new Uint8Array(await answer.arrayBuffer());
    }),
  );
  return faceOf(files);
}

/** The ligatures a PDF's text can hold as single characters, U+FB00 "ff" to U+FB06 "st". */
const LIGATURES = /[\uFB00-\uFB06]/g;

/**
 * Characters that print nothing where a font doesn't draw them, Unicode's default ignorables: a
 * soft hyphen, a zero-width space, joiners, direction marks and an emoji's variation selector.
 */
const IGNORABLE = /\p{Default_Ignorable_Code_Point}/gu;

/**
 * Text as a document sets it: composed, so an accented letter is one character; ligatures pasted
 * from a PDF as their letters; and nothing that prints nothing.
 */
export const setAs = (text: string): string =>
  text
    .normalize('NFC')
    .replace(LIGATURES, (ligature) => ligature.normalize('NFKC'))
    .replace(IGNORABLE, '');

/**
 * Characters Inter's files don't have, each set as one they do that reads the same: the hyphen and
 * the non-breaking hyphen as a hyphen-minus, the figure dash and the horizontal bar as the en and
 * em dashes, the figure and narrow no-break spaces as a no-break space, a hair space as a thin one,
 * and the round bullets as the bullet and the middle dot.
 */
const STAND_INS: Readonly<Record<string, string>> = {
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '\u2013',
  '\u2015': '\u2014',
  '\u2007': '\u00A0',
  '\u202F': '\u00A0',
  '\u200A': '\u2009',
  '\u25CF': '\u2022',
  '\u2219': '\u00B7',
};

const MARK = /^\p{M}$/u;

/** The file of `face` that has a character, or none. */
const fileFor = (face: Face, character: string): FontFile | undefined => {
  const code = character.codePointAt(0) ?? 0;
  return face.files.find(({ font }) => font.hasGlyphForCodePoint(code));
};

/** A character as the face draws it: itself where a file has it, else its stand-in, if any. */
const drawnAs = (face: Face, character: string): string =>
  fileFor(face, character) === undefined ? (STAND_INS[character] ?? character) : character;

/** `text` (as `setAs` gives it) as the face draws it: each character no file has as its stand-in. */
export const drawnText = (face: Face, text: string): string =>
  Array.from(text, (character) => drawnAs(face, character)).join('');

/**
 * `text` (as `setAs` gives it) in stretches, each set from one of the face's files: the first that
 * has each character, a mark staying with the letter it sits on where that file has it. A stretch's
 * text is as it's drawn, a character no file has as its stand-in. One with no stand-in goes with
 * the stretch before it, to print as that file's mark for a missing glyph (Inter's is a black bar
 * reading "NO GLYPH"): say so first, with `lacks`.
 */
export function piecesOf(face: Face, text: string): Piece[] {
  const pieces: { file: FontFile; text: string }[] = [];
  const first = face.files[0];
  if (first === undefined) return [];
  for (const original of text) {
    const character = drawnAs(face, original);
    const last = pieces.at(-1);
    const keepsMark =
      last !== undefined &&
      MARK.test(character) &&
      last.file.font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0);
    const file = keepsMark ? last.file : (fileFor(face, character) ?? last?.file ?? first);
    if (last?.file === file) last.text += character;
    else pieces.push({ file, text: character });
  }
  return pieces;
}

/** How wide `text` (as `setAs` gives it) is set at `size` points, in points, kerned. */
export function widthOf(face: Face, text: string, size: number): number {
  let width = 0;
  for (const { file, text: part } of piecesOf(face, text)) {
    const { font } = file;
    const { positions } = font.layout(part);
    let units = 0;
    for (const { xAdvance } of positions) units += xAdvance;
    width += (units * size) / font.unitsPerEm;
  }
  return width;
}

/**
 * A stretch of text as it's drawn, `x` points in from where its run starts: characters the face
 * has, as drawn, or one it has nothing for, which prints as its file's mark for a missing glyph,
 * given as SVG path data in the file's units, y up, `unitsPerEm` of them to the size. Either way,
 * `text` is what it says.
 */
export type Stretch =
  | { readonly x: number; readonly text: string }
  | {
      readonly x: number;
      readonly text: string;
      readonly mark: string;
      readonly unitsPerEm: number;
    };

/**
 * `text` (as `setAs` gives it) at `size` points, in stretches as it's drawn: the characters the
 * face has, and each it has nothing for as the mark the PDF prints in its place, each stretch
 * where the PDF sets it.
 */
export function stretchesOf(face: Face, text: string, size: number): Stretch[] {
  const stretches: Stretch[] = [];
  let before = '';
  let shown: { x: number; text: string } | undefined;
  for (const { file, text: part } of piecesOf(face, text)) {
    for (const character of part) {
      if (file.font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0)) {
        if (shown === undefined) {
          shown = { x: widthOf(face, before, size), text: '' };
          stretches.push(shown);
        }
        shown.text += character;
      } else {
        const { font } = file;
        const mark = font.getGlyph(0).path.toSVG();
        const x = widthOf(face, before, size);
        stretches.push({ x, text: character, mark, unitsPerEm: font.unitsPerEm });
        shown = undefined;
      }
      before += character;
    }
  }
  return stretches;
}

/**
 * The characters of `text` (as `setAs` gives it) that none of the face's files has, nor its
 * stand-in, each once. White space isn't drawn, so none is named.
 */
export function lacks(face: Face, text: string): string[] {
  const missing = new Set<string>();
  for (const character of text) {
    if (/\s/u.test(character)) continue;
    if (fileFor(face, drawnAs(face, character)) === undefined) missing.add(character);
  }
  return [...missing];
}
