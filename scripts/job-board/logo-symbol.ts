import type { Pixels } from './logo-ico';

/*
 * The symbol that many a wide logo starts with, before the company's name. It can still be made out
 * on a tile, where the name can't be read.
 */

export type Colour = readonly [number, number, number];

/** A part of a picture, by where it is on it. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How many times longer than wide a part is, or wider than long. */
export const aspectOf = ({ width, height }: Pick<Box, 'width' | 'height'>) =>
  Math.max(width / height, height / width);

/** A part of a logo with nothing beside it that touches it: a symbol, a letter or a few. */
interface Piece {
  box: Box;
  /** The mean of its colours. */
  colour: Colour;
}

/** The pieces of a logo from left to right, each with a gap after it from top to bottom. */
function piecesOf({ data, width }: Pixels, within: Box, isBare: (pixel: number) => boolean) {
  const pieces: Piece[] = [];
  let open: { left: number; top: number; bottom: number; sum: number[]; count: number } | undefined;
  const close = (right: number) => {
    if (open === undefined) return;
    const { left, top, bottom, sum, count } = open;
    const [red = 0, green = 0, blue = 0] = sum.map((part) => part / count);
    const box = { left, top, width: right - left, height: bottom - top + 1 };
    pieces.push({ box, colour: [red, green, blue] });
    open = undefined;
  };
  for (let x = within.left; x < within.left + within.width; x += 1) {
    let isGap = true;
    for (let y = within.top; y < within.top + within.height; y += 1) {
      const pixel = y * width + x;
      if (isBare(pixel)) continue;
      isGap = false;
      open ??= { left: x, top: y, bottom: y, sum: [0, 0, 0], count: 0 };
      open.top = Math.min(open.top, y);
      open.bottom = Math.max(open.bottom, y);
      open.count += 1;
      for (const part of [0, 1, 2]) {
        open.sum[part] = (open.sum[part] ?? 0) + (data[4 * pixel + part] ?? 0);
      }
    }
    if (isGap) close(x);
  }
  close(within.left + within.width);
  return pieces;
}

/** The one in the middle, by size. */
export const middleOf = (all: readonly number[]) =>
  all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
/** Whether two colours are plainly not the same. */
const areApart = (one: Colour, other: Colour) =>
  Math.hypot(...one.map((part, at) => part - (other[at] ?? 0))) > 60;

/** The most pieces a symbol is in, such as one made of dots. */
const MOST_PIECES = 8;

/**
 * The symbol a wide logo starts with, where it has one. It's about as wide as it's high, and stands
 * out from the letters after it: by a gap wider than theirs, by its height, or by a colour of its
 * own. A name's first letter does by one of them at most.
 */
export function symbolIn(
  picture: Pixels,
  within: Box,
  isBare: (pixel: number) => boolean,
): Box | undefined {
  const pieces = piecesOf(picture, within, isBare);
  /** The gap after each. */
  const gaps = pieces.slice(1).map(({ box }, at) => {
    const { left = 0, width = 0 } = pieces[at]?.box ?? {};
    return box.left - left - width;
  });
  for (let count = 1; count <= MOST_PIECES && count < pieces.length; count += 1) {
    const [its, name] = [pieces.slice(0, count), pieces.slice(count)];
    const isWhole = count === 1;
    const top = Math.min(...its.map(({ box }) => box.top));
    const bottom = Math.max(...its.map(({ box }) => box.top + box.height));
    const { left = 0, width = 0 } = its.at(-1)?.box ?? {};
    const symbol = {
      left: within.left,
      top,
      width: left + width - within.left,
      height: bottom - top,
    };
    // Several that are wider than that together are letters.
    if (aspectOf(symbol) > (isWhole ? 2 : 1.5) || symbol.height < 0.6 * within.height) continue;
    const gap = gaps[count - 1] ?? 0;
    // With next to nothing after it, it's the whole logo less an end of it.
    if (within.width - symbol.width - gap < 0.6 * symbol.width) continue;
    if (gaps.slice(0, count - 1).some((inside) => inside >= gap)) continue;

    const isApart = gap >= 1.8 * middleOf(gaps.slice(count));
    const room = gap / within.height;
    const heights = name.map(({ box }) => box.height);
    const taller = symbol.height / Math.max(middleOf(heights), heights[0] ?? 0);
    const [first] = its;
    const isOther =
      isWhole &&
      first !== undefined &&
      name.every((letter) => areApart(letter.colour, first.colour));
    if (
      (isApart && room >= 0.1 && taller >= 1.1) ||
      (isApart && room >= 0.06 && isOther) ||
      (room >= 0.04 && isOther && taller >= 1.2) ||
      // A wider one so close to the name has likely grown together with a letter.
      (isWhole && taller >= 1.8 && (aspectOf(symbol) < 1.3 || room >= 0.06))
    ) {
      return symbol;
    }
  }
  return undefined;
}
