/*
 * fillfree's page script starts once in a frame. The browser puts it into the boards' pages by
 * itself, and the side panel or a run puts it into a page of a site the person allowed
 * (`src/app/panel/page-script.ts`), which may happen twice over, as two looks can meet. A second
 * copy would answer every message under a name of its own and watch the page twice. The mark it
 * leaves is in the script's own world, which the page's scripts can't see.
 */

/** The name the running script's mark is kept under, in its own world. */
const RUNNING = 'fillfreePageScript';

/** A mark only this file leaves: a copy's check that it's still fillfree's. */
const isCheck = (mark: unknown): mark is () => boolean => typeof mark === 'function';

/**
 * Whether the page script should start in this frame: not where a copy already runs, unless that
 * copy is fillfree's no longer, as one left on the page by an update of fillfree is. `alive` says
 * whether this copy is still fillfree's, and is kept for the next one to ask.
 */
export function startsOnce(
  alive: () => boolean,
  world: Record<string, unknown> = globalThis,
): boolean {
  const running = world[RUNNING];
  if (isCheck(running) && running()) return false;
  world[RUNNING] = alive;
  return true;
}
