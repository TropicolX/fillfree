/*
 * A light card rising in as paper (DESIGN 5.1, "The card that needs you stays light"): held part
 * of the way through, the card and all it sits in are drawn whole, and only what's on it is faded.
 */

/**
 * Every animation under `room` held at one moment: `ms` into the room's own rise, past the delay
 * before it.
 */
export function heldAt(room: Element, ms: number): void {
  const start = room.getAnimations()[0]?.effect?.getTiming().delay ?? 0;
  for (const each of room.getAnimations({ subtree: true })) {
    each.pause();
    each.currentTime = start + ms;
  }
}

/** The opacity of `card` and of each thing it sits in, up to the body, where any isn't whole. */
export function fadedAround(card: Element): string[] {
  const faded: string[] = [];
  for (let at: Element | null = card; at !== null && at !== document.body; at = at.parentElement) {
    const { opacity } = getComputedStyle(at);
    if (opacity !== '1') faded.push(`${at.tagName.toLowerCase()} ${opacity}`);
  }
  return faded;
}
