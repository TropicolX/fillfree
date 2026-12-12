/**
 * Focuses `target` once it can take focus. A menu, open or still closing, makes the rest of the
 * page inert, and a change picked from it can show before the menu has gone; so it's tried again
 * each frame, for up to half a second.
 */
export function focusOnceReachable(target: HTMLElement | null | undefined, frames = 30) {
  if (!target?.isConnected) return;
  if (target.closest('[inert]') === null) target.focus();
  else if (frames > 0) {
    requestAnimationFrame(() => {
      focusOnceReachable(target, frames - 1);
    });
  }
}
