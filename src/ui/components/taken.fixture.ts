/** A colour token as it resolves inside `where`, as a computed colour. */
function colourOf(token: string, where: Element): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  where.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

/**
 * For a browser test: how an answer button looks, its fill (what sweeps in behind it where it's
 * taken) and its words.
 */
export const lookOf = (answer: Element) => ({
  fill: getComputedStyle(answer, '::before').backgroundColor,
  words: getComputedStyle(answer).color,
});

/**
 * How an answer taken looks where it sits (DESIGN 7, "A pick is seen taken"): filled in cobalt, its
 * words the colour on cobalt.
 */
export const takenIn = (where: Element) => ({
  fill: colourOf('--primary', where),
  words: colourOf('--on-primary', where),
});
