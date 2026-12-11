import fontkit, { type Font } from '@pdf-lib/fontkit';

/*
 * The fonts documents are set in, read with pdf-lib's own fontkit, so what's measured here is
 * what the PDF sets. A typeface's weight comes as several files, one for each group of scripts
 * (Latin, Latin Extended, Vietnamese, Greek, Cyrillic), and each character is set from the first
 * file that has it. Widths are kerned, as the PDF is written with each pair's adjustment.
 */

/** One weight or style of a typeface: its files, in the order a character is looked for in them. */
export interface Face {
  readonly files: readonly Font[];
}

/** A stretch of text set from one of a face's files. */
export interface Piece {
  readonly font: Font;
  readonly text: string;
}

/** Reads a face from its files' bytes, in the order a character is looked for in them. */
export function faceOf(files: readonly Uint8Array[]): Face {
  return { files: files.map((bytes) => fontkit.create(bytes)) };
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
 * Text as a document sets it: composed, so an accented letter is one character; ligatures pasted
 * from a PDF as their letters; and no soft hyphens, which mark where a word may break, not a
 * character to print.
 */
export const setAs = (text: string): string =>
  text
    .normalize('NFC')
    .replace(LIGATURES, (ligature) => ligature.normalize('NFKC'))
    .replace(/\u00AD/g, '');

const MARK = /^\p{M}$/u;

/** The file of `face` that has a character, or none. */
const fileFor = (face: Face, character: string): Font | undefined => {
  const code = character.codePointAt(0) ?? 0;
  return face.files.find((file) => file.hasGlyphForCodePoint(code));
};

/**
 * `text` (as `setAs` gives it) in stretches, each set from one of the face's files: the first that
 * has each character, a mark staying with the letter it sits on where that file has it. A
 * character no file has goes with the stretch before it, to print as the font's empty box: say so
 * first, with `lacks`.
 */
export function piecesOf(face: Face, text: string): Piece[] {
  const pieces: { font: Font; text: string }[] = [];
  const first = face.files[0];
  if (first === undefined) return [];
  for (const character of text) {
    const last = pieces.at(-1);
    const keepsMark =
      last !== undefined &&
      MARK.test(character) &&
      last.font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0);
    const font = keepsMark ? last.font : (fileFor(face, character) ?? last?.font ?? first);
    if (last?.font === font) last.text += character;
    else pieces.push({ font, text: character });
  }
  return pieces;
}

/** How wide `text` (as `setAs` gives it) is set at `size` points, in points, kerned. */
export function widthOf(face: Face, text: string, size: number): number {
  let width = 0;
  for (const { font, text: part } of piecesOf(face, text)) {
    const { positions } = font.layout(part);
    let units = 0;
    for (const { xAdvance } of positions) units += xAdvance;
    width += (units * size) / font.unitsPerEm;
  }
  return width;
}

/** The characters of `text` (as `setAs` gives it) that none of the face's files has, each once. */
export function lacks(face: Face, text: string): string[] {
  const missing = new Set<string>();
  for (const character of text) {
    if (/\s/u.test(character)) continue;
    if (fileFor(face, character) === undefined) missing.add(character);
  }
  return [...missing];
}
