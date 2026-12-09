import { browser } from 'wxt/browser';
import { createListener, type Contract, type Handlers, type Transport } from './protocol';

/**
 * The browser rejects a message nobody is listening for (a closed side panel, a tab without fillfree's
 * content script). Treat that as "no reply", so the client can say so in plain words.
 */
export async function missingReceiverAsUndefined(reply: Promise<unknown>): Promise<unknown> {
  try {
    return await reply;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Receiving end does not exist')) {
      return undefined;
    }
    throw error;
  }
}

/** To the background and every open extension page. */
export const runtimeTransport: Transport = (envelope) =>
  missingReceiverAsUndefined(browser.runtime.sendMessage(envelope));

/** To the content script in one tab, or in one frame of it. */
export function tabTransport(tabId: number, frameId?: number): Transport {
  return (envelope) =>
    missingReceiverAsUndefined(
      browser.tabs.sendMessage(tabId, envelope, frameId === undefined ? undefined : { frameId }),
    );
}

/**
 * Answers `contract` in this context. Returns a function that stops listening. Under a `name`, it
 * can be addressed apart from the other listeners a message reaches, as one frame of a tab is.
 */
export function listen<C extends Contract>(
  contract: C,
  handlers: Handlers<C>,
  name?: string,
): () => void {
  const listener = createListener(contract, handlers, browser.runtime.id, name);
  browser.runtime.onMessage.addListener(listener);
  return () => {
    browser.runtime.onMessage.removeListener(listener);
  };
}
