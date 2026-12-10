import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { OfferedModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { KeyChange } from './ChangeKey';
import type { ModelChange } from './ChangeModel';
import { YourAi } from './YourAi';

/*
 * Settings' "Your AI" for its browser tests: the section over a stand-in for the person's
 * connections and the AI layer, shared by the test files that use it.
 */

let root: Root | undefined;

/** Takes the section off the page. Each test file runs it after every test. */
export function unmount(): void {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
}

export const connection = (id: string, kind: Connection['kind'], model: string): Connection => ({
  id,
  kind,
  model,
  capabilities: DEFAULT_CAPABILITIES[kind],
});

type Test = (connection: Connection, signal: AbortSignal) => Promise<void>;

/** What "Change model" lists for any connection here; the dialog has tests of its own. */
const MODELS: OfferedModel[] = [
  { id: 'llama-local', name: 'llama-local' },
  { id: 'llama-big', name: 'llama-big' },
];

/**
 * The section, over `connected` with `chosen` in use, the store it switches (its reads failing
 * after `reads`, a switch failing where `switching` throws), `test` for "Test it", `changeKey` for
 * "Change key", and how "Remove" goes: `removal` says whether OpenAI confirmed a sign-out, or
 * throws. What was asked to be removed is in the list it gives back.
 */
export function show(
  connected: Connection[],
  chosen?: string,
  {
    reads = Infinity,
    switching = () => undefined,
    test = () => Promise.resolve(),
    limit,
    removal = () => true,
    changeKey = () => Promise.resolve(),
    models = () => Promise.resolve(MODELS),
  }: {
    reads?: number;
    switching?: () => void;
    test?: Test;
    limit?: number;
    removal?: () => boolean;
    changeKey?: KeyChange['changeKey'];
    models?: ModelChange['models'];
  } = {},
): { removed: Connection[]; asked: { toConnect: number } } {
  let all = connected;
  let inUse = chosen;
  let left = reads;
  const removed: Connection[] = [];
  const asked = { toConnect: 0 };
  const connections = {
    list: () => {
      left -= 1;
      return left < 0 ? Promise.reject(new Error('IndexedDB closed')) : Promise.resolve(all);
    },
    default: () => Promise.resolve(all.find(({ id }) => id === inUse) ?? all[0]),
    makeDefault: (id: string) =>
      Promise.resolve().then(() => {
        switching();
        inUse = id;
      }),
  };
  const remove = (gone: Connection) =>
    Promise.resolve().then(() => {
      const confirmed = removal();
      removed.push(gone);
      all = all.filter(({ id }) => id !== gone.id);
      if (inUse === gone.id) inUse = undefined;
      return { confirmed };
    });
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(YourAi, {
        connections,
        test,
        remove,
        changeKey,
        models,
        change: (changing: Connection, model: OfferedModel) => {
          const kept = { ...changing, model: model.id };
          all = all.map((each) => (each.id === kept.id ? kept : each));
          return Promise.resolve(kept);
        },
        onConnect: () => {
          asked.toConnect += 1;
        },
        ...(limit === undefined ? {} : { limit }),
      }),
    );
  });
  return { removed, asked };
}
