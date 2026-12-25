/*
 * What the glides read off the page (DESIGN 5.4): how far a part is drawn from its place, whether
 * two boxes share any of their area, and the motion tokens' values.
 */

/** How long after a press what changes on the page is taken as the press's. */
export const AFTER_A_PRESS = 2000;

/** A part's box against its scope's. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How far a glide going has its part from its place, and how far faded in, as it is drawn now. */
export function offsetOf(part: Element): { x: number; y: number; opacity: number } {
  const style = getComputedStyle(part);
  const { e, f } =
    style.transform === 'none' ? { e: 0, f: 0 } : new DOMMatrixReadOnly(style.transform);
  return { x: e, y: f, opacity: Number(style.opacity) };
}

/**
 * The most two places differ by with nothing to see: one read under a glide going comes back a hair
 * off the one it was read at.
 */
export const HAIR = 0.5;

/** Whether two boxes share any of their area, by more than a hair: two edge to edge don't. */
export const overlap = (one: Box, other: Box) =>
  one.left + HAIR < other.left + other.width &&
  other.left + HAIR < one.left + one.width &&
  one.top + HAIR < other.top + other.height &&
  other.top + HAIR < one.top + one.height;

/** The box round two others, and so round what goes from one to the other. */
export function around(one: Box, other: Box): Box {
  const left = Math.min(one.left, other.left);
  const top = Math.min(one.top, other.top);
  return {
    left,
    top,
    width: Math.max(one.left + one.width, other.left + other.width) - left,
    height: Math.max(one.top + one.height, other.top + other.height) - top,
  };
}

/** How much of a part's foot is cut off as it opens, as it is drawn now. */
export function cutOf(part: Element): number {
  const [, , foot] = getComputedStyle(part)
    .clipPath.replace(/^inset\(/, '')
    .split(' ');
  return Number.parseFloat(foot ?? '') || 0;
}

/** How far short of its end a part on its way to a width is drawn, or past it, below nothing. */
export const shortOf = (part: Element) =>
  Number.parseFloat(getComputedStyle(part).marginInlineEnd) || 0;

/** A design token's value, as `scope` has it. */
export const tokenOf = (scope: Element, name: string) =>
  getComputedStyle(scope).getPropertyValue(name).trim();

/** A design token's number, as `scope` has it, or `otherwise` where it has none. */
export function numberOf(scope: Element, name: string, otherwise: number): number {
  const value = Number.parseFloat(tokenOf(scope, name));
  return Number.isNaN(value) ? otherwise : value;
}
