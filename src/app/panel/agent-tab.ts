import { browser } from 'wxt/browser';
import type { Where } from '../../agent/driver';
import type { Outcome } from '../../agent/loop';
import type { Transport } from '../../messaging/protocol';
import { tabTransport } from '../../messaging/transports';
import { formIn, formOf, readFrames, readTab, type Read, type Tabs } from './beside';
import { putPageScriptIn } from './page-script';

/*
 * The agent's tab, as the panel drives it: where its form is now, found in
 * whichever frame holds it, and going to another address in it. The agent's panel
 * hands both to the agent's page (`drivenPage`), which looks for its form again whenever the
 * frame it had stops answering.
 */

/** How long a page may take to load once the tab is sent to it. */
const LOAD_WAIT = 30_000;

/**
 * Finds the form in a tab: of the frames whose scripts answer, the one that read the most
 * questions, as the panel finds the form beside it. On a site the person allowed, nothing put
 * fillfree's script in, so where none answers it's put in and the tab is read again. Nothing where
 * still no script of fillfree's answers, as on a site fillfree may not use.
 */
export function formLocator(
  tabId: number,
  read: Read = readTab,
  lineTo: (tabId: number) => Transport = tabTransport,
  putIn: (tabId: number) => Promise<boolean> = putPageScriptIn,
): () => Promise<Where | undefined> {
  return async () => {
    let frames = await readFrames(tabId, read);
    if (frames.length === 0 && (await putIn(tabId))) frames = await readFrames(tabId, read);
    const form = formOf(frames);
    if (form === undefined) return undefined;
    const transport = lineTo(tabId);
    return { frame: form.frame, transport, form: formIn(tabId, form.frame, transport) };
  };
}

/** Brings a tab forward in its window, as "Show me" does: the person may be on another. */
export const toFront =
  (
    tabId: number,
    tabs: { update: (tabId: number, change: { active: true }) => Promise<unknown> } = browser.tabs,
  ) =>
  () =>
    tabs.update(tabId, { active: true });

/** The part of the browser's tabs going to an address uses, so a test can stand in for it. */
export interface Going {
  update: (tabId: number, change: { url: string }) => Promise<unknown>;
  onUpdated: Tabs['onUpdated'];
}

/**
 * Takes a tab to an address and waits for the page there to load: done once the load that
 * began after the tab was sent there is complete, and not done, with why, when the browser
 * won't go there or the page takes too long. A load the old page finishes meanwhile isn't the
 * new page's. Whether fillfree may use the site is asked before (`mayUse`, in the loop).
 */
export function navigator(
  tabId: number,
  tabs: Going = browser.tabs,
  wait: (ms: number, then: () => void) => () => void = (ms, then) => {
    const timer = setTimeout(then, ms);
    return () => {
      clearTimeout(timer);
    };
  },
): (url: string) => Promise<Outcome> {
  return (url) =>
    new Promise<Outcome>((done) => {
      let began = false;
      const finish = (outcome: Outcome) => {
        stopWaiting();
        tabs.onUpdated.removeListener(loading);
        done(outcome);
      };
      const loading: Parameters<Tabs['onUpdated']['addListener']>[0] = (id, change) => {
        if (id !== tabId) return;
        if (change.status === 'loading') began = true;
        if (began && change.status === 'complete') finish({ done: true });
      };
      const stopWaiting = wait(LOAD_WAIT, () => {
        finish({ done: false, why: 'the page took too long to load' });
      });
      tabs.onUpdated.addListener(loading);
      tabs.update(tabId, { url }).catch(() => {
        finish({ done: false, why: 'the browser would not go there' });
      });
    });
}
