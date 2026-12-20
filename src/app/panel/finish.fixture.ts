/*
 * The finish around a status line (DESIGN 7, "The finish"), as the browser draws it: the brand's
 * card, its display line and its stamp, and how they sit.
 */

/** The card a status line is in at a finish, where it is one. */
const cardOf = (status: Element): Element | null => status.closest('[data-finish]');

/** The stamp in a finish's card, where there is one: unheard, with the check. */
export function stampOf(status: Element): Element | undefined {
  const stamp = cardOf(status)?.firstElementChild;
  return stamp?.getAttribute('aria-hidden') === 'true' && stamp.querySelector('svg path') !== null
    ? stamp
    : undefined;
}

/** A finish's display line as the eye reads it, and its word on the highlighter. */
export function shownOf(status: Element): { line: string; marked: string } | undefined {
  const line = cardOf(status)?.querySelector('p[aria-hidden="true"]');
  if (line === null || line === undefined) return undefined;
  return { line: line.textContent, marked: line.lastElementChild?.textContent ?? '' };
}

/**
 * How a finish sits once the stamp has landed: whether the card is the brand's, how far the
 * stamp is from the card's top right corner, the room between the display line and the stamp, and
 * how far under the display line what's theirs starts.
 */
export async function finishLayout(status: Element) {
  const card = cardOf(status);
  const stamp = stampOf(status);
  const line = card?.querySelector('p[aria-hidden="true"]');
  if (card === null || stamp === undefined || line === null || line === undefined) {
    throw new Error('No finish here.');
  }
  await Promise.all(stamp.getAnimations().map(({ finished }) => finished));
  const words = document.createRange();
  words.selectNodeContents(line);
  const [c, s, l, w, n] = [card, stamp, line, words, status].map((each) =>
    each.getBoundingClientRect(),
  );
  if (c === undefined || s === undefined || l === undefined || w === undefined || n === undefined) {
    throw new Error('Nothing measured.');
  }
  return {
    brand: card.getAttribute('data-surface') === 'brand',
    fromCorner: Math.max(c.right - s.right, s.top - c.top),
    room: s.left - w.right,
    nextUnder: n.top - l.bottom,
  };
}
