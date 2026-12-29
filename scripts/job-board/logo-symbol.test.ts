import { describe, expect, it } from 'vitest';
import { symbolIn, type Colour } from './logo-symbol';

/* Made-up logos: plain boxes on a picture with nothing else on it. */

const [BLUE, SKY, RED, WINE]: readonly Colour[] = [
  [0, 60, 200],
  [40, 130, 220],
  [200, 30, 40],
  [170, 30, 40],
];
/** A box: how far right and down it is, how wide and high, and its colour. */
type Shape = readonly [x: number, y: number, width: number, height: number, colour?: Colour];

/** Where the symbol is that's found in a logo made of boxes. */
function found(...shapes: readonly Shape[]) {
  const width = Math.max(...shapes.map(([x, , across]) => x + across));
  const height = Math.max(...shapes.map(([, y, , down]) => y + down));
  const data = new Uint8Array(4 * width * height);
  for (const [left, top, across, down, colour = BLUE] of shapes) {
    for (let y = top; y < top + down; y += 1) {
      for (let x = left; x < left + across; x += 1) {
        data.set([...(colour ?? []), 255], 4 * (y * width + x));
      }
    }
  }
  const within = { left: 0, top: 0, width, height };
  const symbol = symbolIn({ data, width, height }, within, (pixel) => data[4 * pixel + 3] === 0);
  return symbol && [symbol.left, symbol.top, symbol.width, symbol.height];
}

/** A name's six letters from a place on, each 30 wide, in the middle of a logo 100 high. */
const name = (from: number, height = 60, gap = 10): Shape[] =>
  Array.from({ length: 6 }, (_, at) => [from + (30 + gap) * at, (100 - height) / 2, 30, height]);
const SQUARE = [0, 0, 100, 100] as const;

describe('the symbol a logo starts with', () => {
  it('stands apart from the name, and higher than it', () => {
    expect(found(SQUARE, ...name(120))).toEqual([0, 0, 100, 100]);
    // As high as the letters, it could be one of them.
    expect(found(SQUARE, ...name(120, 90))).toEqual([0, 0, 100, 100]);
    expect(found(SQUARE, ...name(120, 92))).toBeUndefined();
    // Nor does it stand far enough apart only as the letters are so close.
    expect(found(SQUARE, ...name(109, 80, 4))).toBeUndefined();
    expect(found(SQUARE, ...name(110, 80, 4))).toEqual([0, 0, 100, 100]);
  });

  it('stands further from the name than its letters from each other', () => {
    expect(found(SQUARE, ...name(118, 80))).toEqual([0, 0, 100, 100]);
    expect(found(SQUARE, ...name(117, 80))).toBeUndefined();
  });

  it('can be as high as the name where it has a colour of its own', () => {
    expect(found([...SQUARE, RED], ...name(118, 100))).toEqual([0, 0, 100, 100]);
    expect(found([...SQUARE, SKY], ...name(118, 100))).toEqual([0, 0, 100, 100]);
    expect(found([...SQUARE, RED], ...name(106, 100, 2))).toEqual([0, 0, 100, 100]);
    expect(found([...SQUARE, RED], ...name(105, 100, 2))).toBeUndefined();
    // A first letter in another colour is no further from the next.
    expect(found([...SQUARE, RED], ...name(110, 100))).toBeUndefined();
    // And one letter that has the colour too makes it the name's.
    const letters = name(118, 100);
    expect(found([...SQUARE, RED], ...letters, [358, 0, 30, 100, WINE])).toBeUndefined();
  });

  it('can be as near as a letter where it has its own colour and is higher', () => {
    expect(found([...SQUARE, RED], ...name(110, 82))).toEqual([0, 0, 100, 100]);
    expect(found([...SQUARE, RED], ...name(110, 86))).toBeUndefined();
    expect(found([...SQUARE, RED], ...name(104, 82))).toEqual([0, 0, 100, 100]);
    expect(found([...SQUARE, RED], ...name(103, 82))).toBeUndefined();
  });

  it('can be as near as a letter where it’s much higher', () => {
    expect(found(SQUARE, ...name(103, 54))).toEqual([0, 0, 100, 100]);
    expect(found(SQUARE, ...name(110, 58))).toBeUndefined();
    // A wide one that near has grown together with a letter.
    expect(found([0, 0, 140, 100], ...name(143, 54))).toBeUndefined();
    expect(found([0, 0, 140, 100], ...name(146, 54))).toEqual([0, 0, 140, 100]);
  });

  it('is higher than the name’s first letter and than most of them', () => {
    const [, ...low] = name(120);
    expect(found(SQUARE, [120, 0, 30, 100], ...low)).toBeUndefined();
    const [, ...high] = name(120, 96);
    expect(found(SQUARE, [120, 20, 30, 60], ...high)).toBeUndefined();
  });

  it('is all of its piece, however that’s made', () => {
    const steps: Shape[] = [
      [0, 40, 50, 60],
      [50, 0, 30, 70],
      [80, 30, 20, 40],
    ];
    expect(found(...steps, ...name(120))).toEqual([0, 0, 100, 100]);
  });

  it('can be made of a few pieces', () => {
    const dots: Shape[] = [
      [0, 0, 45, 45],
      [55, 55, 45, 45],
    ];
    expect(found(...dots, ...name(130))).toEqual([0, 0, 100, 100]);
    // With no more between them and the name than between each other, they're a part of it.
    const apart: Shape[] = [
      [0, 0, 40, 40],
      [60, 60, 40, 40],
    ];
    expect(found(...apart, ...name(121))).toEqual([0, 0, 100, 100]);
    expect(found(...apart, ...name(120))).toBeUndefined();
    // However high they are, they can't be as near as a letter.
    const near: Shape[] = [
      [0, 0, 48, 48],
      [52, 52, 48, 48],
    ];
    expect(found(...near, ...name(110, 50))).toBeUndefined();
  });

  it('is not a first word', () => {
    // In one piece, as where its letters are joined.
    expect(found([0, 0, 200, 100], ...name(230))).toEqual([0, 0, 200, 100]);
    expect(found([0, 0, 202, 100], ...name(232))).toBeUndefined();
    const letters = (width: number): Shape[] => [
      [0, 0, width, 100],
      [width + 10, 0, width, 100],
    ];
    expect(found(...letters(70), ...name(190))).toEqual([0, 0, 150, 100]);
    expect(found(...letters(72), ...name(194))).toBeUndefined();
  });

  it('is in eight pieces at most', () => {
    const stripes = (count: number): Shape[] =>
      Array.from({ length: count }, (_, at) => [10 * at, 0, 6, 100]);
    expect(found(...stripes(8), ...name(100))).toEqual([0, 0, 76, 100]);
    expect(found(...stripes(9), ...name(110))).toBeUndefined();
  });

  it('is most of the logo’s height', () => {
    expect(found([0, 20, 60, 60, RED], ...name(80, 100))).toEqual([0, 20, 60, 60]);
    expect(found([0, 20, 59, 59, RED], ...name(80, 100))).toBeUndefined();
    // How far it stands from the name is by the logo's height too.
    expect(found([0, 20, 60, 60, RED], ...name(65, 100, 2))).toBeUndefined();
  });

  it('has a name after it', () => {
    expect(found(SQUARE)).toBeUndefined();
    expect(found(SQUARE, [120, 20, 60, 60])).toEqual([0, 0, 100, 100]);
    expect(found(SQUARE, [120, 20, 58, 60])).toBeUndefined();
  });
});
