import type { Tick } from './ticks';

/** Which way a count is ticking into place, from the animation it plays: none where it's still. */
function tickOf(figure: Element): Tick | undefined {
  const names = figure
    .getAnimations()
    .flatMap((each) => (each instanceof CSSAnimation ? [each.animationName] : []));
  if (names.some((name) => name.includes('tick-up'))) return 'up';
  if (names.some((name) => name.includes('tick-down'))) return 'down';
  return undefined;
}

/**
 * For a browser test: each count in `where`, in order, with which way it's ticking into place
 * (DESIGN 7, "A count ticks as an answer lands").
 */
export const ticksIn = (where: Element) =>
  [...where.querySelectorAll('span')]
    .filter((span) => /^\d+$/.test(span.textContent))
    .map((figure) => [figure.textContent, tickOf(figure)]);
