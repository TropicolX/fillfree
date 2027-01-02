import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { OfferedModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { WayIn } from '../ai-sign-in/way-in';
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
 * The section, over `theirs` with `chosen` in use, the store it switches (its reads failing
 * after `reads`, each after the first waiting for `readAgain`, a switch failing where `switching` throws), `test` for "Test it", `changeKey` for
 * "Change key", and how "Remove" goes: `removal` says whether OpenAI confirmed a sign-out, or
 * throws. What was asked to be removed is in the list it gives back. The ones in `signedOut` have
 * no key or sign-in here, till a key is kept for them or `signIn` has saved them; `begin` signs
 * one in without that, and `end` takes another's away.
 */
export function show(
  theirs: Connection[],
  chosen?: string,
  {
    reads = Infinity,
    readAgain = () => Promise.resolve(),
    switching = () => undefined,
    test = () => Promise.resolve(),
    limit,
    removal = () => true,
    changeKey = () => Promise.resolve(),
    models = () => Promise.resolve(MODELS),
    signedOut = [],
    signIn = {
      steps: [],
      connect: () => new Promise(() => undefined),
      endingOf: () => undefined,
      undo: () => Promise.resolve(),
    },
  }: {
    signIn?: WayIn;
    signedOut?: readonly string[];
    reads?: number;
    readAgain?: () => Promise<void>;
    switching?: () => void;
    test?: Test;
    limit?: number;
    removal?: () => boolean;
    changeKey?: KeyChange['changeKey'];
    models?: ModelChange['models'];
  } = {},
): {
  removed: Connection[];
  asked: { toConnect: number };
  begin: (id: string) => void;
  end: (id: string) => void;
} {
  let all = theirs;
  let inUse = chosen;
  let left = reads;
  let wasRead = false;
  const removed: Connection[] = [];
  const asked = { toConnect: 0 };
  const out = new Set(signedOut);
  const connected = () => all.filter(({ id }) => !out.has(id));
  const connections = {
    list: () => {
      left -= 1;
      if (left < 0) return Promise.reject(new Error('IndexedDB closed'));
      const isAgain = wasRead;
      wasRead = true;
      return isAgain ? readAgain().then(() => all) : Promise.resolve(all);
    },
    connected: () => Promise.resolve(connected()),
    default: () => Promise.resolve(connected().find(({ id }) => id === inUse) ?? connected()[0]),
    makeDefault: (id: string) =>
      Promise.resolve().then(() => {
        switching();
        inUse = id;
      }),
    save: (connected: Connection) => {
      all = all.map((each) => (each.id === connected.id ? connected : each));
      out.delete(connected.id);
      return Promise.resolve();
    },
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
        changeKey: async (...asking: Parameters<KeyChange['changeKey']>) => {
          await changeKey(...asking);
          out.delete(asking[0].id);
        },
        models,
        change: (changing: Connection, model: OfferedModel) => {
          const kept = { ...changing, model: model.id };
          all = all.map((each) => (each.id === kept.id ? kept : each));
          return Promise.resolve(kept);
        },
        signInTo: () => signIn,
        onConnect: () => {
          asked.toConnect += 1;
        },
        ...(limit === undefined ? {} : { limit }),
      }),
    );
  });
  return { removed, asked, begin: (id) => out.delete(id), end: (id) => out.add(id) };
}
