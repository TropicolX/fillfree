import type { IconPressed } from '../../background/icon-press';

/*
 * The side panel hearing of a press of fillfree's icon while it's open (DESIGN, "The panel beside
 * a form on a site fillfree may not use yet"; `src/background/icon-press.ts`).
 */

/**
 * What the panel does at a press of the icon in its own window: beside a form on a site the
 * person hasn't allowed fillfree on, it looks again, so the press gets the panel's ask; anywhere
 * else it closes, as the icon did before. A press from before the panel opened is the one that
 * opened it, and changes nothing. A check that fails is no form to allow.
 */
export function iconHeard({
  opened,
  windowOf,
  formToAllow,
  look,
  close,
}: {
  /** When the panel opened, by the same clock as the press. */
  opened: number;
  /** The panel's own window; nothing where it can't say. */
  windowOf: () => Promise<number | undefined>;
  /** Whether the tab beside the panel shows a form on a site the person hasn't allowed. */
  formToAllow: () => Promise<boolean>;
  look: () => void;
  close: () => void;
}) {
  return async ({ windowId, at }: IconPressed): Promise<void> => {
    if (at <= opened) return;
    if ((await windowOf().catch(() => undefined)) !== windowId) return;
    if (await formToAllow().catch(() => false)) look();
    else close();
  };
}
