import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { iconSvg } from '../../../scripts/brand/render-icons';

const BRAND = import.meta.dirname;
const INK = [0x0e, 0x0f, 0x1a, 255];

async function render(size: 16 | 24 | 32 | 48 | 96 | 128) {
  const svg = await iconSvg(BRAND, size);
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
  const pixel = (x: number, y: number) => [
    ...image.pixels.subarray((y * size + x) * 4, (y * size + x) * 4 + 4),
  ];
  return { svg, image, pixel };
}

/** The rectangles a drawing is made of, in order: tile, field, fill, caret. */
function rects(svg: string) {
  return [...svg.matchAll(/<rect ([^>]*)\/>/g)].map(([, attributes]) => {
    const number = (name: string) =>
      Number(new RegExp(`\\b${name}="([\\d.]+)"`).exec(attributes ?? '')?.[1] ?? 0);
    return { x: number('x'), y: number('y'), width: number('width'), height: number('height') };
  });
}

describe('the app icon', () => {
  it.each([16, 24, 32, 48] as const)(
    'is drawn on the %ipx pixel grid, with a solid caret',
    async (size) => {
      const { svg, image, pixel } = await render(size);
      expect([image.width, image.height]).toEqual([size, size]);
      const shapes = rects(svg);
      expect(shapes).toHaveLength(4);
      for (const { x, y, width, height } of shapes) {
        expect(
          [x, y, width, height].every(Number.isInteger),
          `a rect at ${x},${y} is off the grid`,
        ).toBe(true);
      }
      const caret = shapes[3];
      if (!caret) throw new Error('no caret');
      for (let y = caret.y; y < caret.y + caret.height; y++) {
        for (let x = caret.x; x < caret.x + caret.width; x++)
          expect(pixel(x, y), `caret at ${x},${y}`).toEqual(INK);
      }
    },
  );

  it('draws 96px on whole pixels, with a solid caret between its round ends', async () => {
    const { svg, pixel } = await render(96);
    const shapes = rects(svg);
    for (const { x, y, width, height } of shapes) {
      expect([x, y, width, height].every(Number.isInteger), `a rect at ${x},${y}`).toBe(true);
    }
    expectSolidCaret(pixel, shapes[3], 0, 3);
  });

  it('puts the 96px drawing inside 16px of clear space for the store icon (Chrome Web Store)', async () => {
    const { svg, pixel } = await render(128);
    for (let i = 0; i < 128; i++) {
      for (const [x, y] of [
        [i, 15],
        [i, 112],
        [15, i],
        [112, i],
      ] as const) {
        expect(pixel(x, y)[3], `alpha at ${x},${y}`).toBe(0);
      }
    }
    expect(pixel(64, 17)[3], 'the tile starts at 16').toBe(255);
    expectSolidCaret(pixel, rects(svg)[3], 16, 3);
  });
});

/** Every pixel of the caret is ink, apart from `ends` rows at the top and bottom where it is round. */
function expectSolidCaret(
  pixel: (x: number, y: number) => number[],
  caret: { x: number; y: number; width: number; height: number } | undefined,
  offset: number,
  ends: number,
) {
  if (!caret) throw new Error('no caret');
  for (let y = caret.y + ends; y < caret.y + caret.height - ends; y++) {
    for (let x = caret.x; x < caret.x + caret.width; x++) {
      expect(pixel(x + offset, y + offset), `caret at ${x},${y}`).toEqual(INK);
    }
  }
}
