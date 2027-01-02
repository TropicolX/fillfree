import { browser } from 'wxt/browser';
import { browserLanguageModel } from '../../ai/adapters/chrome-ai';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { keyName, type Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES, providerFor, testConnection } from '../../ai/connections';
import { ProviderError, toProviderError } from '../../ai/errors';
import { listModels, type ModelChoice } from '../../ai/models';
import { PROVIDERS, type ProviderRef } from '../../ai/providers';
import { SiteAccessDenied } from '../../ai/sites';
import { AGAIN, ELSEWHERE, endingOf, notAllowed } from './endings';
import type { Ending, WayIn, WayOn } from './way-in';

/** Another model of the same list, for where the one they picked didn't answer. */
const ANOTHER: WayOn = { does: 'model', words: 'Pick another model' };

/** It answered, and has no model fillfree could use. */
class NoModels extends Error {
  override name = 'NoModels';
}

const stopped = () => new ProviderError('cancelled', 'Stopped by the user');

/** A way in that lists its models, for the person to pick one. */
export interface ListedWayIn extends WayIn {
  /** The next try asks which model again. */
  unpick: () => void;
}

/**
 * An AI with a key of theirs, or a server at an address: its models, the one they pick, and that
 * one tried, with nothing kept till it has answered (SPEC 2.3, providers 2, 4 and 5). Where there's
 * one model there's nothing to pick.
 */
export function listedWayIn({
  connection: { id, kind, baseUrl },
  key,
  site,
  host,
  words,
  refused,
  noModels,
  waysOn,
}: {
  connection: Pick<Connection, 'id'> &
    Partial<Pick<Connection, 'baseUrl'>> & { kind: Parameters<typeof listModels>[0] };
  key: string | undefined;
  /** The site the browser's asked for, as the person presses, and its name for them. */
  site: string;
  host: string;
  /** Its first step, and the title over it. */
  words: { find: string; finding: string };
  /** What a key it turns down comes to. */
  refused: Ending;
  /** What having none to use comes to. */
  noModels: Ending;
  /** What to do about it where it can't be reached or asked. */
  waysOn: readonly WayOn[];
}): ListedWayIn {
  const ai: ProviderRef = { kind, ...(baseUrl === undefined ? {} : { host }) };
  let models: readonly ModelChoice[] = [];
  let picked: ModelChoice | undefined;
  let last: ModelChoice | undefined;
  return {
    steps: [
      { words: words.find, title: words.finding },
      { words: 'Pick one', title: 'pick a model.' },
      { words: 'Write with it', title: 'trying it out.' },
    ],
    connect: async ({ connections, signal, trial, onAt, choose }) => {
      // Before anything else: browsers ask only while handling the person's press.
      const allowed = browser.permissions.request({ origins: [site] });
      if (models.length === 0) {
        onAt(0);
        if (!(await allowed)) throw new SiteAccessDenied([site]);
        models = await listModels(kind, { baseUrl, apiKey: key });
        if (signal.aborted) throw stopped();
        if (models.length === 0) throw new NoModels();
      }
      if (picked === undefined && models.length > 1) onAt(1);
      picked ??= models.length === 1 ? models[0] : await choose(models, last);
      if (picked === undefined) throw new NoModels();
      const model = (last = picked);
      onAt(2, {
        small: trial ? `${model.name} writes one short answer, from your resume.` : model.name,
      });
      const connection: Connection = {
        ...{ id, kind, model: model.id },
        ...(baseUrl === undefined ? {} : { baseUrl }),
        capabilities: {
          ...DEFAULT_CAPABILITIES[kind],
          ...(model.contextTokens ? { contextTokens: model.contextTokens } : {}),
        },
      };
      // Tried with the key in hand, so one that doesn't work is never kept.
      const provider = await providerFor(connection, {
        secrets: { get: (name) => Promise.resolve(name === keyName(id) ? key : undefined) },
        chatgpt: chatGptAccount(),
        languageModel: browserLanguageModel(),
      });
      const wrote = await testConnection(provider, signal, trial);
      if (signal.aborted) throw stopped();
      await connections.save(connection, key);
      return { connection, wrote };
    },
    endingOf: (error) => {
      if (error instanceof SiteAccessDenied) return notAllowed(host);
      if (error instanceof NoModels) return noModels;
      if (toProviderError(error).kind === 'auth') return refused;
      const ending = endingOf(error, ai);
      if (ending === undefined) return undefined;
      const isModel = picked !== undefined && models.length > 1;
      return {
        ...ending,
        ...(toProviderError(error).kind === 'quota' && {
          body:
            kind === 'gemini'
              ? `It resets at midnight Pacific time. Try again then, or pick another ${isModel ? 'model' : 'way'}.`
              : `Add credit with ${PROVIDERS[kind].name}, then try again.`,
        }),
        ways: isModel ? [AGAIN, ANOTHER, ELSEWHERE] : waysOn,
      };
    },
    unpick: () => {
      picked = undefined;
    },
    undo: () => Promise.resolve(),
  };
}
