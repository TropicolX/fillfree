import { browser } from 'wxt/browser';
import type { Notice } from '../app/panel/agent-notice';
import { logger } from '../lib/logger';
import { openPanel } from '../lib/panels';

/*
 * The auto-apply agent's notifications (SPEC 4.9): sent from the side panel, where its run is, and
 * answered here in the background, as the panel may be closed by the time one is pressed. A press
 * brings the application forward, with the panel beside it. Each carries its tab in its ID.
 */

const AGENT = 'fillfree-agent-';

/** A notification's ID, for the tab its application is in. */
export const agentNoticeId = (tabId: number | undefined): string =>
  `${AGENT}${tabId ?? 'none'}-${crypto.randomUUID()}`;

/**
 * The tab a notification of the agent's is about, by its ID: `gone` where it was sent without one.
 * Nothing for another's.
 */
export function agentNoticeTab(id: string): number | 'gone' | undefined {
  if (!id.startsWith(AGENT)) return undefined;
  const tabId = Number.parseInt(id.slice(AGENT.length), 10);
  return Number.isNaN(tabId) ? 'gone' : tabId;
}

/** Sends one of the agent's notifications, with the manifest's own icon. */
export function notifyOfAgent(notice: Notice, tabId: number | undefined): void {
  browser.notifications
    .create(agentNoticeId(tabId), {
      type: 'basic',
      iconUrl: browser.runtime.getManifest().icons?.['128'] ?? '',
      title: notice.title,
      message: notice.message,
    })
    .catch((error: unknown) => {
      logger.warn('Agent: its notification wasn’t shown', error);
    });
}

/** What a press on one does to the browser, so a test can stand in for it. */
export interface Showing {
  /** Opens the panel beside a tab. Straight from the press, or the browser won't. */
  openPanel: (tabId: number) => void;
  /** Brings a tab forward in its window, and says which window that is. Fails where it's gone. */
  bringForward: (tabId: number) => Promise<number>;
  focusWindow: (windowId: number) => Promise<unknown>;
  /** Opens the dashboard's Applications page, where what was filled is kept. */
  openApplications: () => Promise<unknown>;
}

const inBrowser: Showing = {
  openPanel: (tabId) => {
    openPanel(tabId, 'A notification');
  },
  bringForward: async (tabId) => {
    const tab = await browser.tabs.update(tabId, { active: true });
    if (tab === undefined) throw new Error('The tab has gone');
    return tab.windowId;
  },
  focusWindow: (windowId) => browser.windows.update(windowId, { focused: true }),
  openApplications: () =>
    browser.tabs.create({ url: `${browser.runtime.getURL('/dashboard.html')}#/applications` }),
};

/** Shows the application a notification was about, or the Applications page where its tab is gone. */
export async function showApplication(
  tab: number | 'gone',
  showing: Showing = inBrowser,
): Promise<void> {
  if (tab === 'gone') {
    await showing.openApplications();
    return;
  }
  showing.openPanel(tab);
  const windowId = await showing.bringForward(tab).catch(() => undefined);
  await (windowId === undefined ? showing.openApplications() : showing.focusWindow(windowId));
}

/**
 * Shows the application at a press on one of the agent's notifications. Registered as the
 * background starts, so a press wakes it.
 */
export function showAgentOnClick(): void {
  browser.notifications.onClicked.addListener((id) => {
    const tab = agentNoticeTab(id);
    if (tab === undefined) return;
    void browser.notifications.clear(id);
    showApplication(tab).catch((error: unknown) => {
      logger.warn('Agent: its notification’s press opened nothing', error);
    });
  });
}
