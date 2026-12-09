import { registerSecret } from '../../lib/redact';
import { answerFromTab, randomPort, type SignInTabs } from '../sign-in-tab';
import {
  keyFor,
  OpenRouterSignInError,
  readOpenRouterCallback,
  startOpenRouterSignIn,
} from './sign-in';

/**
 * The sites Connect with OpenRouter needs, asked for together from the click (SPEC 2.7): OpenRouter
 * itself, where the code is traded for the key and every request then goes, and the loopback
 * address the sign-in answers to, which fillfree reads from the tab's address. A browser shows
 * that address only to an extension allowed on its site.
 */
export const OPENROUTER_SITES = ['https://openrouter.ai/*', 'http://localhost/*'];

/** The browser APIs Connect with OpenRouter uses. Tests pass fakes. */
export interface ConnectBrowser {
  permissions: { request(permissions: { origins: string[] }): Promise<boolean> };
  tabs: SignInTabs;
}

export interface ConnectOptions {
  /** Injected in tests. */
  fetch?: typeof fetch;
  /** The loopback port for one sign-in: random in the dynamic range, so it rarely meets a server. */
  port?: () => number;
  /** Stops the sign-in and closes its tab. */
  signal?: AbortSignal;
}

/**
 * Connect with OpenRouter (SPEC 2.3): signs in on OpenRouter's page in a new tab and gives back
 * the person's key, for the connect flow to test and save with the connection. Call it straight
 * from the click: it asks the browser for the sites before anything else, and browsers only ask
 * while handling the person's input. A sign-in that doesn't work out is an OpenRouterSignInError.
 */
export function connectOpenRouter(
  browser: ConnectBrowser,
  options: ConnectOptions = {},
): Promise<string> {
  const allowed = browser.permissions.request({ origins: OPENROUTER_SITES });
  return finish(allowed, browser.tabs, options);
}

async function finish(
  allowed: Promise<boolean>,
  tabs: SignInTabs,
  { fetch, port = randomPort, signal }: ConnectOptions,
): Promise<string> {
  if (!(await allowed)) {
    throw new OpenRouterSignInError(
      'no-access',
      "The browser didn't let fillfree reach OpenRouter.",
    );
  }
  const { url, pending } = await startOpenRouterSignIn(port());
  const answer = await answerFromTab(
    tabs,
    url,
    pending.redirectUri,
    () => new OpenRouterSignInError('denied', 'The sign-in tab was closed.'),
    signal,
  );
  const key = await keyFor(readOpenRouterCallback(answer, pending), pending.verifier, fetch);
  // Hidden from this page's logs at once, before the connect flow tests it and saves it.
  registerSecret(key);
  return key;
}
