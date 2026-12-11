import { countryOfProfile } from '../jobs/other-boards';
import type { Profile } from '../profiles/profile';
import { flow, type Block, type Frame, type Placed, type PlacedRule } from './flow';
import type { Colour } from './lines';

/*
 * A document's pages: its flows (the main column, a side one, a header) each laid down its own
 * frame on every page, as many pages as the longest takes. The first page can place its frames
 * apart from the rest, as under a header only it has.
 */

/** A page's width and height, in points. */
export interface Paper {
  readonly width: number;
  readonly height: number;
}

const POINTS_A_MILLIMETRE = 72 / 25.4;

/** ISO A4, 210 by 297 millimetres. */
export const A4: Paper = { width: 210 * POINTS_A_MILLIMETRE, height: 297 * POINTS_A_MILLIMETRE };

/** US Letter, 8.5 by 11 inches. */
export const LETTER: Paper = { width: 612, height: 792 };

/** Paper for a country by its two-letter code, in either case: Letter in the US and Canada. */
export const paperForCountry = (country: string | undefined): Paper => {
  const code = country?.toUpperCase();
  return code === 'US' || code === 'CA' ? LETTER : A4;
};

/**
 * Paper for a profile: its country read as the rest of fillfree reads it, from the country it gives
 * in any of the ways people write one, or from its region and phone without one.
 */
export const paperFor = (profile: Profile): Paper => paperForCountry(countryOfProfile(profile));

/** Where each flow goes on a page, by the flow's name. */
export type Frames = Readonly<Record<string, Frame>>;

/** A rectangle of colour, in points from a page's top left. */
export interface Fill {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly colour: Colour;
}

/**
 * A document's paper, its flows' frames on the first page and on every page after, and what's
 * drawn behind the first page's text, as a band of colour under a header.
 */
export interface Layout {
  readonly paper: Paper;
  readonly first: Frames;
  readonly rest: Frames;
  readonly behind?: readonly Fill[];
}

export interface Page {
  readonly paper: Paper;
  readonly placed: readonly Placed[];
}

export interface Pages {
  readonly pages: readonly Page[];
  /**
   * The flows that didn't fit: one with no frame on the first page, or one with a frame only there
   * (a header) that ran past it.
   */
  readonly overflow: readonly string[];
}

/**
 * Each flow's blocks laid down its frames, page by page. A flow with no frame after the first page
 * keeps what fits there, and is named in `overflow` if anything doesn't. A document has a page
 * even with nothing on it.
 */
export function pagesOf(layout: Layout, flows: Readonly<Record<string, readonly Block[]>>): Pages {
  const overflow: string[] = [];
  const framed: Placed[][][] = [];
  for (const [name, blocks] of Object.entries(flows)) {
    const first = layout.first[name];
    if (first === undefined) {
      if (blocks.length > 0) overflow.push(name);
      continue;
    }
    const rest = layout.rest[name];
    // With no frame after the first page, the rest goes in one endless frame, to be left out.
    const after: Frame = rest ?? { ...first, height: Number.POSITIVE_INFINITY };
    const frames = flow(blocks, (page) => (page === 0 ? first : after));
    if (rest === undefined && frames.length > 1) {
      overflow.push(name);
      framed.push(frames.slice(0, 1));
    } else {
      framed.push(frames);
    }
  }
  const count = Math.max(1, ...framed.map((frames) => frames.length));
  const behind = (layout.behind ?? []).map(({ x, y, width, height, colour }): PlacedRule => ({
    kind: 'rule',
    x,
    y,
    width,
    thickness: height,
    colour,
  }));
  const pages = Array.from({ length: count }, (_, page) => ({
    paper: layout.paper,
    placed: [...(page === 0 ? behind : []), ...framed.flatMap((frames) => frames[page] ?? [])],
  }));
  return { pages, overflow };
}
