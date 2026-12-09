/*
 * fillfree's own layer on a job site (SPEC 2.6): one bare div, added to the page when there's
 * something to show and taken off when there isn't, holding a closed shadow root that everything
 * fillfree draws there lives in. It's styled only from inside that root, with its styles written
 * out, never an extension URL, and it takes no room on the page. Never on LinkedIn, where all of
 * fillfree is in the side panel.
 */

/** Whether a page is LinkedIn's, where nothing of fillfree's is ever drawn (SPEC 2.6). */
export const isLinkedIn = (hostname: string): boolean =>
  hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com');

/**
 * The host's own styles, from inside the root: out of the page's flow and above it, taking no
 * room and no clicks, whatever the page's own styles say of a div. `!important` here outranks
 * any rule of the page's, which an inner `:host` rule otherwise doesn't (CSS Scoping).
 */
const HOST = `:host {
  all: initial !important;
  position: fixed !important;
  inset: 0 auto auto 0 !important;
  width: 0 !important;
  height: 0 !important;
  overflow: visible !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
}`;

/** fillfree's layer on a page, while it's open. */
export interface Layer {
  /** Where fillfree draws: inside the closed root, out of the page's reach. */
  readonly root: ShadowRoot;
  /** Takes the layer off the page, the host and all in it. */
  close: () => void;
}

/**
 * Opens fillfree's layer on a page with `styles` written into it, or nothing on LinkedIn. One is
 * open at a time: whoever opens it closes it.
 */
export function openLayer(
  page: Document,
  styles: string,
  hostname: string = page.location.hostname,
): Layer | undefined {
  if (isLinkedIn(hostname)) return undefined;
  const host = page.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = page.createElement('style');
  style.textContent = `${HOST}\n${styles}`;
  root.append(style);
  page.body.append(host);
  return {
    root,
    close: () => {
      host.remove();
    },
  };
}
