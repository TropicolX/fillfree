import { invariant } from '../lib/invariant';
import { logger } from '../lib/logger';
import type { SecretStore } from '../secrets/secret-store';
import type { SettingsRepository } from '../storage/settings';
import { chromeAi, type LanguageModelApi } from './adapters/chrome-ai';
import { gemini } from './adapters/gemini';
import { openAi } from './adapters/openai';
import { openAiCompatible } from './adapters/openai-compatible';
import { type ChatGptAccount, isSignedIn } from './chatgpt/account';
import { chatGptProvider } from './chatgpt/provider';
import { FREE_CONNECTION_ID, KEY_KEPT, keyName, type Connection } from './connection';
import { desktopClaude } from './desktop/claude';
import { Door } from './desktop/door';
import { DESKTOP_ID, PAIR_NAME } from './desktop/pair';
import { ProviderError, toProviderError, type ProviderErrorKind } from './errors';
import { failuresLogged } from './failures-logged';
import { freeOpenRouterModels, type FreeModel } from './models';
import { keeping } from './not-kept';
import { givingWay } from './openrouter/give-way';
import type { Capabilities, Provider, Request } from './provider';
import { PROVIDERS, type ProviderKind } from './providers';
import type { Spent } from './spent';

/**
 * What each kind can do until the person says otherwise in settings. The router reads these, so
 * they lean careful: a context that's too small sends a task elsewhere, one that's too big fails it.
 * Chrome's built-in AI is light (SPEC 2.3); local models vary, so they're taken at their word.
 */
export const DEFAULT_CAPABILITIES: Readonly<Record<ProviderKind, Capabilities>> = {
  chatgpt: { strong: true, structured: true, streaming: true, contextTokens: 200_000 },
  // The helper takes 400,000 characters at most, the shape asked for included.
  desktop: { strong: true, structured: true, streaming: false, contextTokens: 120_000 },
  gemini: { strong: true, structured: true, streaming: true, contextTokens: 1_000_000 },
  'chrome-ai': { strong: false, structured: true, streaming: true, contextTokens: 4_000 },
  ollama: { strong: true, structured: true, streaming: true, contextTokens: 8_000 },
  'lm-studio': { strong: true, structured: true, streaming: true, contextTokens: 8_000 },
  local: { strong: true, structured: true, streaming: true, contextTokens: 8_000 },
  openai: { strong: true, structured: true, streaming: true, contextTokens: 128_000 },
  anthropic: { strong: true, structured: true, streaming: true, contextTokens: 200_000 },
  openrouter: { strong: true, structured: true, streaming: true, contextTokens: 32_000 },
  compatible: { strong: true, structured: true, streaming: true, contextTokens: 32_000 },
};

/** Where the OpenAI-compatible kinds answer, unless the connection names another address. */
export const DEFAULT_BASE_URL: Readonly<Partial<Record<ProviderKind, string>>> = {
  ollama: 'http://localhost:11434/v1',
  'lm-studio': 'http://localhost:1234/v1',
  openrouter: 'https://openrouter.ai/api/v1',
};

export interface ProviderDeps {
  secrets: Pick<SecretStore, 'get'>;
  /** The person's ChatGPT account, which only a ChatGPT connection uses. */
  chatgpt?: Pick<ChatGptAccount, 'accessToken'> | undefined;
  /** Chrome's `LanguageModel`, in browsers that have one. */
  languageModel?: LanguageModelApi | undefined;
  /** Injected in tests. */
  fetch?: typeof fetch;
  /**
   * Keeps the model a connection gave way to (`Connections.setModel`). Where it's given, the free
   * OpenRouter connection's model, once gone, gives way to the next free one (`givingWay`).
   * Connecting and testing leave it out: they're about the model they were given.
   */
  keepModel?: (id: string, model: string, capabilities: Capabilities) => Promise<unknown>;
}

/** What a free OpenRouter model can do, as the account's list says. */
export function freeModelCapabilities(model: FreeModel): Capabilities {
  return {
    ...DEFAULT_CAPABILITIES.openrouter,
    // The router sends a task that needs a strict JSON schema only where one is taken.
    structured: model.structured,
    ...(model.contextTokens === undefined ? {} : { contextTokens: model.contextTokens }),
  };
}

/**
 * The provider a connection stands for, its key read from the secret store, named with the label
 * the person gave it, so two connections of one kind can be told apart in every message. A
 * request that fails is written to the console with what the provider answered.
 */
export async function providerFor(connection: Connection, deps: ProviderDeps): Promise<Provider> {
  const provider = failuresLogged(labelled(await build(connection, deps), connection));
  const { keepModel } = deps;
  if (connection.id !== FREE_CONNECTION_ID || keepModel === undefined) return provider;
  const apiKey = await deps.secrets.get(keyName(connection.id));
  if (!apiKey) return provider;
  return givingWay(provider, {
    model: connection.model,
    list: () =>
      freeOpenRouterModels({ apiKey, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }) }),
    rebuild: async (next) => {
      const moved = { ...connection, model: next.id, capabilities: freeModelCapabilities(next) };
      return failuresLogged(labelled(await build(moved, deps), moved));
    },
    keep: (next) => keepModel(connection.id, next.id, freeModelCapabilities(next)),
  });
}

/**
 * The pieces a page builds providers with for running tasks, not for connecting or testing: a
 * free model that's gone gives way to the next, kept on the connection.
 */
export const forWork = (
  deps: ProviderDeps,
  connections: Pick<Connections, 'setModel'>,
): ProviderDeps => ({
  ...deps,
  keepModel: (id, model, capabilities) => connections.setModel(id, model, capabilities),
});

const labelled = (provider: Provider, { label }: Connection): Provider =>
  label === undefined ? provider : { ...provider, ref: { ...provider.ref, label } };

async function build(connection: Connection, deps: ProviderDeps): Promise<Provider> {
  const { id, kind, model, capabilities } = connection;
  const send = deps.fetch === undefined ? {} : { fetch: deps.fetch };
  const apiKey = async () => {
    const key = await deps.secrets.get(keyName(id));
    if (!key) throw new ProviderError('auth', `There’s no key saved for ${PROVIDERS[kind].name}.`);
    return key;
  };
  switch (kind) {
    case 'chatgpt':
      invariant(deps.chatgpt, 'A ChatGPT connection needs the ChatGPT account.');
      return chatGptProvider(deps.chatgpt, { id, model, capabilities }, deps.fetch);
    case 'chrome-ai':
      if (!deps.languageModel) {
        throw new ProviderError('unavailable', 'This browser doesn’t have Chrome’s built-in AI.');
      }
      return chromeAi({ id, api: deps.languageModel, capabilities });
    case 'desktop':
      return desktopClaude({ id, door: new Door(await apiKey(), deps.fetch), capabilities });
    case 'gemini':
      return gemini({ id, apiKey: await apiKey(), model, capabilities, ...send });
    case 'openai':
      return openAi({ id, apiKey: await apiKey(), model, capabilities, ...send });
    case 'anthropic': {
      // Anthropic's SDK is most of what the AI layer weighs, so it loads only when it's used.
      const { anthropic } = await import('./adapters/anthropic');
      return anthropic({ id, apiKey: await apiKey(), model, capabilities, ...send });
    }
    case 'ollama':
    case 'lm-studio':
    case 'local':
    case 'openrouter':
    case 'compatible': {
      const baseUrl = connection.baseUrl ?? DEFAULT_BASE_URL[kind];
      if (baseUrl === undefined) {
        throw new ProviderError('bad-request', 'This connection has no address to send to.');
      }
      // Local servers usually take no key; OpenRouter and most endpoints need one.
      const key = await deps.secrets.get(keyName(id));
      return openAiCompatible({
        id,
        ref: {
          kind,
          ...(connection.label === undefined ? {} : { label: connection.label }),
          host: new URL(baseUrl).host,
        },
        baseUrl,
        model,
        capabilities,
        ...(key ? { apiKey: key } : {}),
        ...send,
      });
    }
  }
}

/** A connection saying whether it was given a key, where its kind may go without one. */
const withKey = ({ keyed: _, ...connection }: Connection, key: string | undefined): Connection =>
  KEY_KEPT[connection.kind] === 'maybe' && key !== undefined
    ? { ...connection, keyed: true }
    : connection;

/** The person's connections, kept in settings, with their keys in the secret store. */
export class Connections {
  constructor(
    private readonly settings: Pick<SettingsRepository, 'get' | 'set' | 'update'>,
    private readonly secrets: Pick<SecretStore, 'get' | 'set' | 'delete'>,
  ) {}

  /** Every one the person set up, signed out or not. */
  list(): Promise<Connection[]> {
    return this.settings.get('aiConnections');
  }

  /**
   * The ones that can be used: a connection is signed out while its key or its sign-in isn't here,
   * as after a restore, since a backup has neither, or once OpenAI has ended the session.
   */
  async connected(): Promise<Connection[]> {
    const all = await this.list();
    const here = await Promise.all(all.map((connection) => this.hasKey(connection)));
    return all.filter((_, index) => here[index]);
  }

  private async hasKey({ id, kind, keyed }: Connection): Promise<boolean> {
    try {
      if (kind === 'chatgpt') return await isSignedIn(this.secrets);
      if (KEY_KEPT[kind] !== 'always' && keyed !== true) return true;
      return Boolean(await this.secrets.get(keyName(id)));
    } catch (error) {
      logger.warn('Whether an AI’s key is here couldn’t be read, so it’s left out', error);
      return false;
    }
  }

  /**
   * The one fillfree uses unless a task needs another: the person's choice, or else the first, of
   * the ones that can be used.
   */
  async default(): Promise<Connection | undefined> {
    const [all, id] = await Promise.all([this.connected(), this.settings.get('defaultConnection')]);
    return all.find((connection) => connection.id === id) ?? all[0];
  }

  /** One of theirs whose key or sign-in isn't here, to connect again: their own choice first. */
  async signedOut(): Promise<Connection | undefined> {
    const [all, here, id] = await Promise.all([
      this.list(),
      this.connected(),
      this.settings.get('defaultConnection'),
    ]);
    const gone = all.filter((each) => !here.some((one) => one.id === each.id));
    return gone.find((connection) => connection.id === id) ?? gone[0];
  }

  /** When each connection's used-up free allowance comes back (SPEC 4.9's "Running out"). */
  spent(): Promise<Spent> {
    return this.settings.get('aiSpent');
  }

  /** Marks a connection's free allowance used up until `until`, letting go of those back already. */
  async spend(id: string, until: number, now = Date.now()): Promise<void> {
    await this.settings.update('aiSpent', (spent) => ({
      ...Object.fromEntries(Object.entries(spent).filter(([, back]) => back > now)),
      [id]: until,
    }));
  }

  /** How many requests a day each connection's free allowance holds, where its provider said. */
  limits(): Promise<Readonly<Record<string, number>>> {
    return this.settings.get('aiLimits');
  }

  /** Keeps the day's request limit a connection's provider named as it refused. */
  async keepLimit(id: string, limit: number): Promise<void> {
    await this.settings.update('aiLimits', (limits) => ({ ...limits, [id]: limit }));
  }

  /**
   * Lets go of a connection's used-up allowance and the limit it was told, as it's saved again,
   * given a new key or model, or removed: each may come with an allowance of its own, so it's
   * asked again, and its limit learned again.
   */
  private async unspend(id: string): Promise<void> {
    const without = (kept: Readonly<Record<string, number>>) =>
      Object.fromEntries(Object.entries(kept).filter(([each]) => each !== id));
    await this.settings.update('aiSpent', without);
    await this.settings.update('aiLimits', without);
  }

  /**
   * Adds a connection, or replaces the one with its id, with only the key it was tested with: none
   * drops an old one. The key changes first, so a connection is never listed without its new key,
   * and one that has none, maybe at a new address, is never sent the old one.
   */
  save(connection: Connection, key?: string): Promise<void> {
    return keeping(this.put(connection, key));
  }

  private async put(connection: Connection, key?: string): Promise<void> {
    const name = keyName(connection.id);
    await (key === undefined ? this.secrets.delete(name) : this.secrets.set(name, key));
    const kept = withKey(connection, key);
    // In its own place where it's there already, so the first connection stays the first.
    await this.settings.update('aiConnections', (all) =>
      all.some(({ id }) => id === kept.id)
        ? all.map((each) => (each.id === kept.id ? kept : each))
        : [...all, kept],
    );
    await this.unspend(connection.id);
  }

  /**
   * Changes the model a connection uses, where it stands in the list, so the first connection
   * stays the first. Its key isn't touched: the address is the same, so the key it was tested
   * with is still the one to send.
   */
  async setModel(id: string, model: string, capabilities: Capabilities): Promise<void> {
    const all = await this.list();
    if (!all.some((connection) => connection.id === id)) {
      throw new Error(`There’s no connection ${id}.`);
    }
    await this.settings.set(
      'aiConnections',
      all.map((connection) =>
        connection.id === id ? { ...connection, model, capabilities } : connection,
      ),
    );
    await this.unspend(id);
  }

  /**
   * Replaces the key a connection sends, or with none drops it, and leaves the connection itself
   * as it is, where it is in the list.
   */
  async setKey(id: string, key?: string): Promise<void> {
    if (!(await this.list()).some((connection) => connection.id === id)) {
      throw new Error(`There’s no connection ${id}.`);
    }
    const name = keyName(id);
    await (key === undefined ? this.secrets.delete(name) : this.secrets.set(name, key));
    await this.settings.update('aiConnections', (all) =>
      all.map((each) => (each.id === id ? withKey(each, key) : each)),
    );
    await this.unspend(id);
  }

  async makeDefault(id: string): Promise<void> {
    if (!(await this.list()).some((connection) => connection.id === id)) {
      throw new Error(`There’s no connection ${id}.`);
    }
    await this.settings.set('defaultConnection', id);
  }

  /**
   * Removes a connection and its key. If it was the chosen default, the choice is cleared, so the
   * first connection takes over, and connecting the same one again doesn't make it the default.
   */
  async remove(id: string): Promise<void> {
    const rest = (await this.list()).filter((connection) => connection.id !== id);
    await this.settings.set('aiConnections', rest);
    // First, as a file made with it later would be for a connection that's gone.
    if (id === DESKTOP_ID) await this.secrets.delete(PAIR_NAME);
    await this.secrets.delete(keyName(id));
    await this.unspend(id);
    if ((await this.settings.get('defaultConnection')) === id) {
      await this.settings.set('defaultConnection', null);
    }
  }
}

/** Something worth reading for the small request to ask, and what's kept of the answer. */
export interface Trial {
  messages: Request['messages'];
  /** The answer as it can be shown, or nothing where it can't be. */
  keep: (answer: string) => string | undefined;
}

/** What only says a model can't do the trial, and nothing about whether it answers at all. */
const NOT_THE_TRIAL: ReadonlySet<ProviderErrorKind> = new Set([
  'bad-request',
  'refused',
  'too-large',
]);

/**
 * One small request, as "test connection" sends: it resolves once the provider has answered. A
 * `trial` puts it to use, and its answer comes back where it can be shown; an AI that turns that
 * down is asked the plain question, as it may well do everything else.
 */
export async function testConnection(
  provider: Provider,
  signal?: AbortSignal,
  trial?: Trial,
): Promise<string | undefined> {
  const stop = signal === undefined ? {} : { signal };
  const ask = async (messages: Request['messages']): Promise<string> => {
    const { text } = await provider.text({
      ...{ messages, ...stop },
      ...(trial === undefined ? {} : { thinking: 'off' }),
    });
    if (text.trim() !== '') return text;
    throw new ProviderError('invalid-output', 'The provider answered with nothing.');
  };
  if (trial !== undefined) {
    try {
      return trial.keep(await ask(trial.messages));
    } catch (error) {
      if (!NOT_THE_TRIAL.has(toProviderError(error, signal).kind)) throw error;
    }
  }
  await ask([{ role: 'user', content: 'Reply with the single word: ready' }]);
  return undefined;
}
