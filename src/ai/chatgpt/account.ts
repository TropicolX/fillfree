import { z } from 'zod';
import { logger } from '../../lib/logger';
import { registerSecret } from '../../lib/redact';
import type { SecretStore } from '../../secrets/secret-store';
import type { RetryOptions } from '../retry';
import { keeping } from '../not-kept';
import { answerFromTab, randomPort, type Following, type SignInTabs } from '../sign-in-tab';
import { newHostId, readCallback, SignInError, startSignIn, type SignInFailure } from './authorize';
import { verifyIdToken, type Identity, type SigningKeys } from './id-token';
import { exchangeCode, needsRefresh, refreshTokens, revokeTokens, type Tokens } from './tokens';

/**
 * The sites a ChatGPT sign-in needs, asked for together when the person signs in (SPEC 2.7). The
 * loopback address is where the sign-in tab's answer arrives; fillfree reads it from the tab's
 * address, which a browser shows only to an extension allowed on that site.
 */
export const CHATGPT_SITES = [
  'https://auth.openai.com/*',
  'https://api.openai.com/*',
  'http://127.0.0.1/*',
];

/** The account's one record in the secret store, written whole so its parts always agree. */
const SECRET_NAME = 'provider:chatgpt:account';

/** Refresh failures after which the session can't be used again: only a new sign-in helps. */
const ENDS_SESSION: ReadonlySet<SignInFailure> = new Set(['signed-out', 'unregistered', 'no-plan']);

/** One lock for the session across every fillfree page, so its rotating token is never raced. */
const webLock = async <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request('fillfree-chatgpt-session', task);

/** The browser APIs a sign-in uses. Tests pass fakes. */
export interface SignInBrowser {
  permissions: { request(permissions: { origins: string[] }): Promise<boolean> };
  tabs: SignInTabs;
}

export interface AccountOptions {
  browser: SignInBrowser;
  secrets: Pick<SecretStore, 'get' | 'set'>;
  keys: SigningKeys;
  /** Injected in tests. */
  fetch?: typeof fetch;
  now?: () => number;
  /** The loopback port for one sign-in: random in the dynamic range, so it rarely meets a server. */
  port?: () => number;
  retry?: RetryOptions;
  /** Runs `task` holding the session's lock. A Web Lock, shared by every fillfree page. */
  lock?: <T>(task: () => Promise<T>) => Promise<T>;
}

const Stored = z.object({
  /** fillfree's host ID, made before the first sign-in and kept. */
  hostId: z.string(),
  /** The client ID OpenAI issued; kept after signing out, so signing in again reuses it. */
  clientId: z.string().optional(),
  /** Who signed in last. */
  identity: z.object({ subject: z.string(), email: z.string().optional() }).optional(),
  /** The session, while it lasts. */
  tokens: z
    .object({
      clientId: z.string(),
      accessToken: z.string(),
      refreshToken: z.string(),
      idToken: z.string(),
      expiresAt: z.number(),
      scopes: z.array(z.string()).readonly(),
    })
    .optional(),
});
type Stored = z.infer<typeof Stored>;

/** The account's record as it's kept: none where there's none, or it can't be read. */
async function storedIn(secrets: Pick<SecretStore, 'get'>): Promise<Stored | undefined> {
  const value = await secrets.get(SECRET_NAME);
  if (value === undefined) return undefined;
  let parsed;
  try {
    parsed = Stored.safeParse(JSON.parse(value));
  } catch {
    parsed = undefined;
  }
  if (!parsed?.success) {
    logger.warn('ChatGPT: the saved sign-in could not be read, so it starts over');
    return undefined;
  }
  // Each page's redactor starts empty, so the tokens are hidden from its logs once read.
  const { tokens } = parsed.data;
  if (tokens)
    for (const token of [tokens.accessToken, tokens.refreshToken, tokens.idToken]) {
      registerSecret(token);
    }
  return parsed.data;
}

/** Whether they're signed in with ChatGPT: a backup has no sign-in in it, and OpenAI can end one. */
export const isSignedIn = async (secrets: Pick<SecretStore, 'get'>): Promise<boolean> =>
  (await storedIn(secrets))?.tokens !== undefined;

/** The person's ChatGPT account in fillfree (SPEC 2.3, provider 1): signing in, and who it is. */
export class ChatGptAccount {
  constructor(private readonly options: AccountOptions) {}

  /**
   * Signs in with ChatGPT in a new tab, and says who signed in. Call it straight from the click:
   * it asks the browser for the sites before anything else, and browsers only ask while handling
   * the person's input.
   */
  signIn(following: Following = {}): Promise<Identity> {
    const allowed = this.options.browser.permissions.request({ origins: CHATGPT_SITES });
    return this.finishSignIn(allowed, following);
  }

  /**
   * An access token for a request on the person's plan, refreshed first when it's close to
   * expiring, or when it's `rejected`: a token OpenAI just refused. One page refreshes at a time;
   * the others wait, then use what it saved.
   */
  async accessToken(rejected?: string): Promise<string> {
    const { fetch, now = Date.now, retry } = this.options;
    const stale = (tokens: Tokens) =>
      needsRefresh(tokens, now()) || tokens.accessToken === rejected;
    const stored = await this.load();
    if (stored?.tokens && !stale(stored.tokens)) return stored.tokens.accessToken;
    return this.locked(async () => {
      // Another page may have refreshed it while this one waited.
      const latest = await this.load();
      if (latest?.tokens === undefined) {
        throw new SignInError('signed-out', 'fillfree is not signed in with ChatGPT.');
      }
      if (!stale(latest.tokens)) return latest.tokens.accessToken;
      try {
        const tokens = await refreshTokens(latest.tokens, { fetch, now, retry });
        await this.save({ ...latest, tokens });
        return tokens.accessToken;
      } catch (error) {
        if (error instanceof SignInError && ENDS_SESSION.has(error.reason)) {
          // Who it was stays, so the next sign-in can offer the same account.
          const { hostId, clientId, identity } = latest;
          const client = error.reason === 'unregistered' ? {} : { clientId };
          await this.save({ hostId, ...client, identity });
        }
        throw error;
      }
    });
  }

  /**
   * Signs out: ends the session at OpenAI, then forgets it and who it was, even when OpenAI
   * couldn't confirm the revocation. `confirmed` says which, so the person can be told.
   */
  signOut(): Promise<{ confirmed: boolean }> {
    return this.locked(async () => {
      const stored = await this.load();
      if (stored === undefined) return { confirmed: true };
      const { fetch, retry } = this.options;
      const confirmed =
        stored.tokens === undefined || (await revokeTokens(stored.tokens, { fetch, retry }));
      // The host and the registration stay: signing in again reuses them.
      await this.save({ hostId: stored.hostId, clientId: stored.clientId });
      return { confirmed };
    });
  }

  /** Who signed in last, and whether that session still works. */
  async account(): Promise<{ identity?: Identity; signedIn: boolean }> {
    const stored = await this.load();
    return {
      ...(stored?.identity === undefined ? {} : { identity: stored.identity }),
      signedIn: stored?.tokens !== undefined,
    };
  }

  private async finishSignIn(allowed: Promise<boolean>, following: Following): Promise<Identity> {
    if (!(await allowed)) {
      throw new SignInError('no-access', 'The browser didn’t let fillfree reach OpenAI.');
    }
    let stored = await this.load();
    if (stored === undefined) {
      // OpenAI asks for the host ID to be kept from before the first sign-in.
      stored = { hostId: newHostId() };
      await this.save(stored);
    }
    const { hostId, clientId } = stored;
    const { url, pending } = await startSignIn({
      hostId,
      clientId,
      port: (this.options.port ?? randomPort)(),
      loginHint: stored.identity?.email,
    });
    const answer = await answerFromTab(
      this.options.browser.tabs,
      url,
      pending.redirectUri,
      () => new SignInError('closed', 'The sign-in tab was closed.'),
      following,
    );
    const callback = readCallback(answer, pending);
    const { fetch, now } = this.options;
    let tokens: Tokens;
    try {
      tokens = await exchangeCode(pending, callback, { fetch, now });
    } catch (error) {
      // OpenAI no longer knows the client it issued, so the next sign-in registers again.
      if (error instanceof SignInError && error.reason === 'unregistered') {
        await this.locked(() => this.save({ hostId }));
      }
      throw error;
    }
    const expected = { clientId: tokens.clientId, nonce: pending.nonce };
    const identity = await verifyIdToken(tokens.idToken, expected, this.options.keys, now);
    // Under the session's lock, so a refresh of the old session can't land on top of it.
    await this.locked(() => this.save({ hostId, clientId: tokens.clientId, identity, tokens }));
    return identity;
  }

  private locked<T>(task: () => Promise<T>): Promise<T> {
    return (this.options.lock ?? webLock)(task);
  }

  private load(): Promise<Stored | undefined> {
    return storedIn(this.options.secrets);
  }

  private save(account: Stored): Promise<void> {
    return keeping(this.options.secrets.set(SECRET_NAME, JSON.stringify(account)));
  }
}
