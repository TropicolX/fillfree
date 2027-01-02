import { ProviderError } from './errors';

/*
 * Signing in through a provider's own page, in a tab fillfree watches (the ChatGPT sign-in, and
 * OpenRouter's). The page sends the browser to a loopback address with the answer in it, and
 * fillfree reads it from the tab's address. An extension can't listen on a port, and nothing needs
 * to: browsers report the address of a tab on another site to an extension allowed on that site,
 * even when nothing answers there.
 */

interface BrowserEvent<Listener> {
  addListener(listener: Listener): void;
  removeListener(listener: Listener): void;
}

/** The browser's tabs, as a sign-in uses them. Tests pass fakes. */
export interface SignInTabs {
  create(properties: { url: string }): Promise<{ id?: number }>;
  remove(tabId: number): Promise<void>;
  /** The tab of the page that starts the sign-in; none in a side panel. */
  getCurrent?(): Promise<{ id?: number } | undefined>;
  /** The tab a side panel is beside, as it starts one. */
  query?(asked: { active: true; currentWindow: true }): Promise<{ id?: number }[]>;
  update?(tabId: number, properties: { active: boolean }): Promise<unknown>;
  onUpdated: BrowserEvent<(tabId: number, change: { url?: string }, tab: { url?: string }) => void>;
  onRemoved: BrowserEvent<(tabId: number) => void>;
}

/**
 * A port for one sign-in's loopback address, in the dynamic range (49152 to 65535), so it rarely
 * meets a server. PKCE keeps the answer useless to one that is listening there.
 */
export function randomPort(): number {
  return 49_152 + Math.floor(Math.random() * 16_384);
}

/** The tab the sign-in starts from: its page's own, or the one a side panel is beside. */
async function startedFrom(tabs: SignInTabs): Promise<number | undefined> {
  const own = await tabs.getCurrent?.();
  if (own?.id !== undefined) return own.id;
  const [beside] = (await tabs.query?.({ active: true, currentWindow: true })) ?? [];
  return beside?.id;
}

/** How a sign-in's tab is followed: what stops it, and who's told once it's open. */
export interface Following {
  /** Stops it and closes the tab. */
  signal?: AbortSignal | undefined;
  /** The tab is open: `show` brings it back in front, for someone who has lost it. */
  onTab?: ((show: () => void) => void) | undefined;
}

/**
 * Opens `url` in a new tab and waits for the tab's address to reach `redirectUri`, then shows the
 * page that started the sign-in again (from a side panel, the page beside it), closes the tab and
 * gives back that address. Closing the tab first fails with `closed()`, the caller's own way of
 * saying the person left it.
 */
export function answerFromTab(
  tabs: SignInTabs,
  url: string,
  redirectUri: string,
  closed: () => Error,
  { signal, onTab }: Following = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    let tabId: number | undefined;
    let done = false;
    // Asked now, while that page is still the active tab.
    const opener = startedFrom(tabs).catch(() => undefined);
    const stopFollowing = () => {
      done = true;
      tabs.onUpdated.removeListener(onUpdated);
      tabs.onRemoved.removeListener(onRemoved);
      signal?.removeEventListener('abort', onAbort);
    };
    const closeTab = () => {
      if (tabId !== undefined) void tabs.remove(tabId).catch(() => undefined);
    };
    const finish = (settle: () => void, close: boolean) => {
      stopFollowing();
      if (close) closeTab();
      settle();
    };
    // What each tab reported before `create` said which is the sign-in's. Its answer can come
    // first: a page that sends the browser straight back, as for an account already signed in,
    // can beat `create`'s own reply, and the answer would then be missed for good.
    const before = new Map<number, string>();
    const onUpdated = (id: number, change: { url?: string }, tab: { url?: string }) => {
      const address = change.url ?? tab.url;
      if (address === undefined) return;
      if (tabId === undefined) {
        before.set(id, address);
        return;
      }
      if (id === tabId && isAt(address, redirectUri)) answered(address);
    };
    const answered = (address: string) => {
      stopFollowing();
      // The page that started it comes back before the tab goes; otherwise the browser shows
      // whichever tab sat beside it.
      void opener
        .then(async (page) => {
          if (page !== undefined) await tabs.update?.(page, { active: true });
        })
        .catch(() => undefined)
        .finally(() => {
          closeTab();
          resolve(address);
        });
    };
    const onRemoved = (id: number) => {
      if (id !== tabId) return;
      finish(() => {
        reject(closed());
      }, false);
    };
    const onAbort = () => {
      finish(() => {
        reject(new ProviderError('cancelled', 'Stopped by the user'));
      }, true);
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    tabs.onUpdated.addListener(onUpdated);
    tabs.onRemoved.addListener(onRemoved);
    signal?.addEventListener('abort', onAbort, { once: true });
    tabs.create({ url }).then(
      ({ id }) => {
        // Stopped while the tab was opening: close it as soon as it exists.
        if (done && id !== undefined) {
          void tabs.remove(id).catch(() => undefined);
          return;
        }
        tabId = id;
        const early = id === undefined ? undefined : before.get(id);
        before.clear();
        if (early !== undefined && isAt(early, redirectUri)) answered(early);
        else if (id !== undefined)
          onTab?.(() => {
            void tabs.update?.(id, { active: true }).catch(() => undefined);
          });
      },
      (error: unknown) => {
        finish(() => {
          reject(error instanceof Error ? error : new Error(String(error)));
        }, false);
      },
    );
  });
}

/** Whether `address` is at `target`, query aside. Both are parsed, so ports compare as numbers. */
function isAt(address: string, target: string): boolean {
  try {
    const url = new URL(address);
    const expected = new URL(target);
    return url.origin === expected.origin && url.pathname === expected.pathname;
  } catch {
    return false;
  }
}
