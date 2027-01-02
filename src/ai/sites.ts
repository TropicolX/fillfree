import { sitePattern } from '../permissions/access';
import type { Connection } from './connection';
import { DEFAULT_BASE_URL } from './connections';

/*
 * The sites each connection's requests go to, as the match patterns the browser grants (SPEC 2.7).
 * Every one is an optional permission, asked for when the provider is connected, and the person
 * can take it away again in the browser's settings at any time.
 */

/** Where each provider with a fixed address answers. */
export const API_SITES = {
  gemini: 'https://generativelanguage.googleapis.com/*',
  openai: 'https://api.openai.com/*',
  anthropic: 'https://api.anthropic.com/*',
  openrouter: 'https://openrouter.ai/*',
} as const;

/**
 * The sites fillfree needs the browser's leave for before it asks a connection anything: to test
 * it, list its models or try a key. For the ChatGPT plan that's OpenAI's API and the site that
 * renews its sign-in. A server's is wherever its address points. Chrome's built-in AI runs in the
 * browser, so it needs none.
 */
export function sitesOf(connection: Connection): string[] {
  const { kind } = connection;
  switch (kind) {
    case 'chrome-ai':
      return [];
    // This computer's own address, whichever of its places the helper has: a pattern names no port.
    case 'desktop':
      return ['http://127.0.0.1/*'];
    case 'chatgpt':
      return ['https://auth.openai.com/*', API_SITES.openai];
    // These three always answer at their own address: an address kept on one, as from an
    // imported file, isn't where its requests go (`providerFor` never reads it for them).
    case 'gemini':
    case 'openai':
    case 'anthropic':
      return [API_SITES[kind]];
    // The kinds that speak the chat endpoint go wherever their address says, as `providerFor`
    // sends them: OpenRouter's own unless the connection names another.
    case 'openrouter':
    case 'ollama':
    case 'lm-studio':
    case 'local':
    case 'compatible': {
      const address = connection.baseUrl ?? DEFAULT_BASE_URL[kind];
      return address === undefined ? [] : [patternOf(address)];
    }
  }
}

/** An address's site as a match pattern, or the address as written if it isn't a web address. */
function patternOf(address: string): string {
  try {
    return sitePattern(address);
  } catch {
    return address;
  }
}

/** The person said no when the browser asked for a connection's sites, so nothing was sent. */
export class SiteAccessDenied extends Error {
  override name = 'SiteAccessDenied';
  constructor(readonly sites: readonly string[]) {
    super(`fillfree wasn’t allowed on ${sites.join(', ')}.`);
  }
}

/**
 * Makes something asked of a connection ask the browser for the connection's sites first (SPEC
 * 2.7: when access was removed in the browser's settings, fillfree asks again instead of
 * failing). The browser is asked as the returned function is called, before anything else, so
 * call it straight from the press: browsers show their prompt only while handling the person's
 * input, and Firefox stops counting it after the first await. With access already there, the
 * browser says yes without showing anything. A no rejects with `SiteAccessDenied`, and `run` is
 * never called.
 */
export function askingFirst<Rest extends unknown[], Result>(
  permissions: { request(permissions: { origins: string[] }): Promise<boolean> },
  run: (connection: Connection, ...rest: Rest) => Promise<Result>,
): (connection: Connection, ...rest: Rest) => Promise<Result> {
  return (connection, ...rest) => {
    const sites = sitesOf(connection);
    const allowed =
      sites.length === 0 ? Promise.resolve(true) : permissions.request({ origins: sites });
    return allowed.then((yes) => {
      if (!yes) throw new SiteAccessDenied(sites);
      return run(connection, ...rest);
    });
  };
}
