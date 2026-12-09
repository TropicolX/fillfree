/*
 * Whether fillfree is pinned to the browser's toolbar (SPEC 4.1, step 6), and the moment it
 * becomes so, from the browser's own `action` API: `getUserSettings()`, and `onUserSettingsChanged`
 * where the browser has it (Chrome 130 and later; Firefox has it too). Pinning can't be done from a
 * test, so whether the event comes on a real pin in every browser is unproven: fillfree asks again
 * each second as well, while the step is open, and the event only makes it hear sooner.
 */

/** What the browser says of fillfree's place on the toolbar. */
interface ToolbarSettings {
  isOnToolbar?: boolean;
}

/** The parts of the browser's `action` API that tell whether fillfree is pinned. */
export interface ToolbarApi {
  getUserSettings?: () => Promise<ToolbarSettings>;
  onUserSettingsChanged?: {
    addListener: (listener: (change: ToolbarSettings) => void) => void;
    removeListener: (listener: (change: ToolbarSettings) => void) => void;
  };
}

/** Whether fillfree is on the toolbar; nothing when the browser can't say. */
export async function isPinned(api: ToolbarApi): Promise<boolean | undefined> {
  if (api.getUserSettings === undefined) return undefined;
  try {
    return (await api.getUserSettings()).isOnToolbar;
  } catch {
    return undefined;
  }
}

/** How often fillfree asks again, in case the browser's event doesn't come. */
const ASK_EVERY = 1000;

/**
 * Calls `onPinned` once, the moment fillfree is pinned, or at once if it already is: from the
 * browser's event where it has one, and by asking each second. It stops on its own once pinned,
 * and when the function it returns is called. Where the browser can't say, it never calls.
 */
export function whenPinned(api: ToolbarApi, onPinned: () => void, every = ASK_EVERY): () => void {
  let over = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listener = (change: ToolbarSettings) => {
    if (change.isOnToolbar === true) pinned();
  };
  const stop = () => {
    over = true;
    api.onUserSettingsChanged?.removeListener(listener);
    if (timer !== undefined) clearInterval(timer);
  };
  function pinned() {
    if (over) return;
    stop();
    onPinned();
  }
  const ask = () => {
    void isPinned(api).then((answer) => {
      if (answer === true) pinned();
    });
  };
  api.onUserSettingsChanged?.addListener(listener);
  ask();
  if (api.getUserSettings !== undefined) timer = setInterval(ask, every);
  return stop;
}
