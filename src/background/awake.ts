/*
 * The computer kept awake while the agent's queue has work (SPEC 4.9), through
 * Chrome's and Edge's `power` API, which is an optional permission the person grants on the
 * click that starts their first queue. Firefox has no power API and its manifest never
 * names it: there, and where the permission was declined, the queue runs all the same and its
 * screens say to keep the computer awake.
 */

/** The browser's power API and permissions, as far as keeping awake goes. */
export interface PowerApi {
  power?: { requestKeepAwake: (level: 'system') => void; releaseKeepAwake: () => void };
  permissions: { contains: (permissions: { permissions: 'power'[] }) => Promise<boolean> };
}

/**
 * Told whether the queue has work after each look: keeps the computer awake while it has,
 * where the browser can and the person allowed it, and lets it sleep once it hasn't. Asked
 * afresh each time it's still off, so a permission granted mid-queue is taken up. No work always
 * lets go, though this background never asked: the browser holds a request until it's released,
 * across the service worker's sleeps, and a background woken after one knows nothing of it.
 * A request that waited on the permission isn't made where no work was told meanwhile.
 */
export function keepAwake({ power, permissions }: PowerApi): (busy: boolean) => Promise<void> {
  let awake = false;
  let wanted = false;
  return async (busy) => {
    wanted = busy;
    if (power === undefined) return;
    if (!busy) {
      power.releaseKeepAwake();
      awake = false;
      return;
    }
    if (awake) return;
    const allowed = await permissions.contains({ permissions: ['power'] }).catch(() => false);
    if (!allowed || !wanted) return;
    power.requestKeepAwake('system');
    awake = true;
  };
}
