import type { Paper } from '../../documents/pages';

/** A part of a page, in points from its top left corner. */
export interface Crop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The SVG `viewBox` for `crop` of `paper`, or for the whole of it. */
export const viewOf = (paper: Paper, crop?: Crop): string =>
  [crop?.x ?? 0, crop?.y ?? 0, crop?.width ?? paper.width, crop?.height ?? paper.height]
    .map(String)
    .join(' ');

/** How far in from each side a template's card starts, in points: inside every template's margin. */
const INSET = 28;

/**
 * What a template's card shows of its first page (DESIGN 7, "The picker"): the top, across all
 * but the edges, half as tall as it's wide. The name, the contact line and the first section are
 * there in every template, and that's where each one's idea shows: a band, a heading's style, a
 * typeface, the room round them.
 */
export const topOf = (paper: Paper): Crop => {
  const width = paper.width - 2 * INSET;
  return { x: INSET, y: 0, width, height: width / 2 };
};
