import { useState } from 'react';
import { browser } from 'wxt/browser';
import { browserLanguageModel } from '../../ai/adapters/chrome-ai';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { keyName, type Connection } from '../../ai/connection';
import {
  DEFAULT_CAPABILITIES,
  providerFor,
  testConnection,
  type Connections,
} from '../../ai/connections';
import type { HumanError } from '../../ai/error-messages';
import { toProviderError, type ProviderError } from '../../ai/errors';
import type { ModelChoice } from '../../ai/models';
import type { ProviderKind } from '../../ai/providers';

/** Where a connect screen is: its details, then the models, then the test, then done. */
export type Phase = 'details' | 'finding' | 'model' | 'testing' | 'connected';

/** Where a failure shows: on the field that fixes it, or below the form. */
export type Placement = { field: string } | { problem: HumanError };

export interface ConnectFlow {
  phase: Phase;
  models: readonly ModelChoice[];
  model: string | null;
  /** The chosen model, once there is one. */
  chosen: ModelChoice | undefined;
  problem: HumanError | undefined;
  fieldError: string | undefined;
  busy: boolean;
  setModel: (id: string | null) => void;
  /** The details changed: back to the first step, with the last failure cleared. */
  edited: () => void;
  /**
   * Call it straight from the click: it calls `allow` before anything else, since browsers only
   * ask the person while handling their input. Then it lists the models.
   */
  findModels: (steps: {
    /** Gets fillfree access to the provider: `siteAccess(site)`, or a sign-in that asks for it. */
    allow: () => Promise<boolean>;
    list: () => Promise<ModelChoice[]>;
    /** What to say when `allow` comes back false. */
    denied: HumanError;
    /** What to say when the list is empty. */
    none: HumanError;
  }) => void;
  /**
   * Tests the chosen model with the key in hand, and saves the connection and its key only once
   * that works, so a key, address or model that doesn't work is never kept. A provider with one
   * model (Chrome's built-in AI) passes it as `only`, with nothing to choose.
   */
  connect: (
    base: Pick<Connection, 'id'> & Partial<Pick<Connection, 'baseUrl'>>,
    key?: string,
    only?: ModelChoice,
  ) => void;
}

/** Asks the browser for a provider's site; the person's answer decides. */
export const siteAccess = (site: string) => () => browser.permissions.request({ origins: [site] });

/** The steps every connect screen shares. `place` says where each failure shows. */
export function useConnectFlow(
  kind: ProviderKind,
  connections: Connections,
  place: (failure: ProviderError) => Placement,
): ConnectFlow {
  const [phase, setPhase] = useState<Phase>('details');
  const [models, setModels] = useState<readonly ModelChoice[]>([]);
  const [model, setModel] = useState<string | null>(null);
  const [problem, setProblem] = useState<HumanError>();
  const [fieldError, setFieldError] = useState<string>();

  const clear = () => {
    setProblem(undefined);
    setFieldError(undefined);
  };
  const fail = (error: unknown) => {
    const placed = place(toProviderError(error));
    if ('field' in placed) setFieldError(placed.field);
    else setProblem(placed.problem);
  };

  return {
    phase,
    models,
    model,
    chosen: models.find(({ id }) => id === model),
    problem,
    fieldError,
    busy: phase === 'finding' || phase === 'testing',
    setModel,
    edited: () => {
      setFieldError(undefined);
      if (phase === 'model') setPhase('details');
    },
    findModels: ({ allow, list, denied, none }) => {
      // Before anything else: a later call is no longer part of the person's click.
      const allowed = allow();
      clear();
      setPhase('finding');
      void (async () => {
        try {
          if (!(await allowed)) {
            setProblem(denied);
            setPhase('details');
            return;
          }
          const found = await list();
          setModels(found);
          setModel(null);
          setPhase(found.length > 0 ? 'model' : 'details');
          if (found.length === 0) setProblem(none);
        } catch (error) {
          fail(error);
          setPhase('details');
        }
      })();
    },
    connect: (base, key, only) => {
      const chosen = only ?? models.find(({ id }) => id === model);
      if (!chosen) return;
      if (only) {
        setModels([only]);
        setModel(only.id);
      }
      const connection: Connection = {
        ...base,
        kind,
        model: chosen.id,
        capabilities: {
          ...DEFAULT_CAPABILITIES[kind],
          ...(chosen.contextTokens ? { contextTokens: chosen.contextTokens } : {}),
        },
      };
      clear();
      setPhase('testing');
      void (async () => {
        try {
          const provider = await providerFor(connection, {
            secrets: {
              get: (name) => Promise.resolve(name === keyName(base.id) ? key : undefined),
            },
            chatgpt: chatGptAccount(),
            languageModel: browserLanguageModel(),
          });
          await testConnection(provider);
          await connections.save(connection, key);
          setPhase('connected');
        } catch (error) {
          fail(error);
          setPhase('model');
        }
      })();
    },
  };
}
