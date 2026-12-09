import type { WxtViteConfig } from 'wxt';

/** A Vite plugin, as WXT's own Vite takes it. */
type Plugin = Extract<NonNullable<WxtViteConfig['plugins']>[number], { name: string }>;

/** WXT's context, which it makes for every content script before the script's own code runs. */
const CONTEXT = /[\\/]wxt[\\/]dist[\\/]utils[\\/]content-script-context\.mjs(?:\?.*)?$/;
/** What the context does as it's made, from the method's opening line to the next method's. */
const ANNOUNCING = /(\n\tstopOldScripts\(\) \{)[\s\S]*?(\n\t\}\n\tverifyScriptStartedEvent\()/;
/** Any way left of telling the page something. */
const PAGE_SIGNAL = /postMessage|dispatchEvent/;

/**
 * Starts fillfree's content scripts without telling the page (SPEC 2.6). As WXT makes a content
 * script's context it announces the script, so that an older copy left in the tab by an update
 * stops: a `CustomEvent` on the document and a `postMessage` to the window, both named with the
 * extension's ID. A job site's own scripts get the message whatever they listen for, and one that
 * knows fillfree's ID can wait for the event. WXT has a switch for the message and none for the
 * event, so both are taken out here. A copy an update leaves behind is cut off from fillfree
 * anyway: the browser no longer delivers it messages, and `ctx.isInvalid` says so to code that
 * asks.
 */
export function contentScriptsWithoutPageSignals(): Plugin {
  return { name: 'fillfree:content-scripts-without-page-signals', transform: withoutPageSignals };
}

/** WXT's content-script context with its announcement taken out, or null for every other module. */
export function withoutPageSignals(code: string, id: string): string | null {
  if (!CONTEXT.test(id)) return null;
  const quiet = code.replace(ANNOUNCING, '$1$2');
  // Fails the build when WXT changes, rather than quietly shipping a signal to the page again.
  if (quiet === code || PAGE_SIGNAL.test(quiet)) {
    throw new Error(
      'WXT no longer starts content scripts as fillfree:content-scripts-without-page-signals expects.',
    );
  }
  return quiet;
}
