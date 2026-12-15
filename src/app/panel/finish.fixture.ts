/*
 * The finish beside a status line (DESIGN 7, "The finish"), as the browser draws it: the stamp,
 * and how it and the words sit.
 */

/** The stamp beside a status line, where there is one: before it, unheard, with the check. */
export function stampOf(status: Element): Element | undefined {
  const before = status.previousElementSibling;
  return before?.getAttribute('aria-hidden') === 'true' && before.querySelector('svg path') !== null
    ? before
    : undefined;
}

/**
 * How a finish sits, once the stamp has landed: how far the stamp's middle is from the line's,
 * the room between it and the words, and how far under what was done what's next starts.
 */
export async function finishLayout(status: Element) {
  const stamp = stampOf(status);
  const done = status.querySelector('strong');
  const last = status.lastChild;
  if (stamp === undefined || done === null || last === null) throw new Error('No finish here.');
  await Promise.all(stamp.getAnimations().map(({ finished }) => finished));
  const next = document.createRange();
  next.setStartAfter(done);
  next.setEndAfter(last);
  const [s, p, d, n] = [stamp, status, done, next].map((each) => each.getBoundingClientRect());
  if (s === undefined || p === undefined || d === undefined || n === undefined) {
    throw new Error('Nothing measured.');
  }
  return {
    offCentre: Math.abs((s.top + s.bottom) / 2 - (p.top + p.bottom) / 2),
    room: p.left - s.right,
    nextUnder: n.top - d.bottom,
  };
}
