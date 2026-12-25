import { browser } from 'wxt/browser';
import { logger } from './logger';

/**
 * The browser's own side panel: Chrome's and Edge's, or Firefox's sidebar. WXT's types are Chrome's,
 * so each browser's API is described here as it may or may not be.
 */
export const panels = browser as unknown as {
  sidePanel?: {
    setPanelBehavior(options: { openPanelOnActionClick: boolean }): Promise<void>;
    open(options: { tabId: number } | { windowId: number }): Promise<void>;
  };
  sidebarAction?: { toggle(): Promise<void>; open(): Promise<void> };
};

/**
 * Opens fillfree's panel in a tab's window; one open there already stays as it is. Browsers open it
 * only in answer to the person, so it's called straight from their press. `from` names the press,
 * for the log where the panel doesn't open.
 */
export function openPanel(tabId: number, from: string): void {
  const opened = panels.sidePanel ? panels.sidePanel.open({ tabId }) : panels.sidebarAction?.open();
  opened?.catch((error: unknown) => {
    logger.warn(`${from}: the side panel didn’t open`, error);
  });
}
