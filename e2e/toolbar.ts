import type { BrowserContext, Page } from '@playwright/test';

/*
 * fillfree's toolbar icon, pressed. A test can't reach the toolbar, so the icon is pressed
 * through Chrome's own protocol, which lets fillfree into the tab as a person's click does. The
 * browser needs `--enable-unsafe-extension-debugging` for it.
 */

export const PRESSABLE_ICON = ['--enable-unsafe-extension-debugging'];

/** Presses fillfree's icon on the tab showing `address`, as a person's click on it does. */
export async function pressIcon(context: BrowserContext, extensionId: string, address: string) {
  const browser = context.browser();
  if (browser === null) throw new Error('There’s no browser to press the icon in.');
  const session = await browser.newBrowserCDPSession();
  // Chrome's own commands, newer than Playwright's list of them.
  const send = session.send.bind(session) as (method: string, params: object) => Promise<unknown>;
  const { targetInfos } = (await send('Target.getTargets', { filter: [{ type: 'tab' }] })) as {
    targetInfos: { targetId: string; url: string }[];
  };
  const tab = targetInfos.find(({ url }) => url === address);
  if (tab === undefined) throw new Error(`No tab shows ${address}.`);
  await send('Extensions.triggerAction', { id: extensionId, targetId: tab.targetId });
  await session.detach();
}

/** The browser's prompt for a site, answered yes in the panel, from the press on. */
export const answerYes = (panel: Page) =>
  panel.evaluate(() => {
    const real = chrome.permissions.contains.bind(chrome.permissions);
    let allowed = false;
    chrome.permissions.request = () => {
      allowed = true;
      return Promise.resolve(true);
    };
    chrome.permissions.contains = (asked: chrome.permissions.Permissions) =>
      allowed ? Promise.resolve(true) : real(asked);
  });
