import { page } from 'vitest/browser';

/** A colour as it's drawn: red, green and blue, 0 to 255. */
export type Colour = readonly [number, number, number];

export interface Picture {
  width: number;
  height: number;
  /** The colour drawn at a pixel of it, from its top left. */
  at: (x: number, y: number) => Colour;
}

/**
 * For a browser test: an element as the browser draws it now, so a test can say what a person sees
 * where its styles alone can't: Firefox and Chromium draw the same ones differently.
 */
export async function pictureOf(element: Element): Promise<Picture> {
  const image = new Image();
  image.src = `data:image/png;base64,${await page.screenshot({ element, base64: true, save: false })}`;
  await image.decode();
  const { width, height } = image;
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (context === null) throw new Error('No canvas to read the picture with.');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  return {
    width,
    height,
    at: (x, y) => {
      const from = 4 * (y * width + x);
      return [data[from] ?? 0, data[from + 1] ?? 0, data[from + 2] ?? 0];
    },
  };
}
