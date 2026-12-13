import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import type { SettingsRepository } from '../../storage/settings';
import type { Totals } from '../../totals/totals';
import { useFinishedSteps, withShown } from './finished';
import type { StepId } from './steps';

/*
 * The steps the person has finished, as onboarding's bar sees them, while the store is still
 * answering: its first read and a step's write can each land in any order.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A promise that settles only when the test says so. */
function held<T>() {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

/** A store of finished steps whose read and writes each answer only when the test lets them. */
function slowStore(stored: string[]) {
  const read = held<string[]>();
  const write = held<undefined>();
  let kept = [...stored];
  const settings = {
    get: () => read.promise,
    update: async (_key: string, change: (now: string[]) => string[]) => {
      await write.promise;
      kept = change(kept);
      return kept;
    },
  } as unknown as Pick<SettingsRepository, 'get' | 'update'>;
  return {
    settings,
    answerRead: () => {
      read.settle(stored);
    },
    answerWrite: () => {
      write.settle(undefined);
    },
  };
}

/** Shows the finished steps, as words, and hands back the way to finish one. */
function show(
  settings: Pick<SettingsRepository, 'get' | 'update'>,
  totals: Pick<Totals, 'countOnce'> = { countOnce: () => Promise.resolve() },
) {
  const hand: { finish: (step: StepId) => Promise<void> } = { finish: () => Promise.resolve() };
  function Steps() {
    const { done, finish } = useFinishedSteps(settings, totals);
    hand.finish = finish;
    return createElement('p', null, done.join(' '));
  }
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(createElement(Steps));
  return {
    hand,
    shown: () => host.textContent,
  };
}

/** Lets what the store just answered reach the page. */
const settle = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 50);
  });

it('keeps a step finished here while the list read before it comes in, and once it is stored', async () => {
  const store = slowStore(['resume']);
  const page = show(store.settings);
  await settle();
  const finishing = page.hand.finish('ai');
  await settle();
  expect(page.shown()).toBe('ai');

  // The stored list was read before "ai" was finished, and lands first.
  store.answerRead();
  await settle();
  expect(page.shown()).toBe('resume ai');

  store.answerWrite();
  await finishing;
  await settle();
  expect(page.shown()).toBe('resume ai');
});

it('takes what another tab stored, and keeps what this page finished that the store lacks', () => {
  expect(withShown(['resume', 'ai'], ['resume'])).toEqual(['resume', 'ai']);
  expect(withShown(['resume'], ['ai'])).toEqual(['resume', 'ai']);
  expect(withShown([], [])).toEqual([]);
});

it('counts a step in the day’s totals once it’s kept as finished, and not one that isn’t', async () => {
  const counted: string[] = [];
  const totals = {
    countOnce: (name: string) => {
      counted.push(name);
      return Promise.resolve();
    },
  } as Pick<Totals, 'countOnce'>;
  const store = slowStore([]);
  const page = show(store.settings, totals);
  store.answerRead();
  await settle();
  const finishing = page.hand.finish('resume');
  await settle();
  expect(counted).toEqual([]);

  store.answerWrite();
  await finishing;
  expect(counted).toEqual(['setup finished: resume']);

  const failing = show(
    {
      get: () => Promise.resolve([]),
      update: () => Promise.reject(new Error('The disk is full')),
    } as unknown as Pick<SettingsRepository, 'get' | 'update'>,
    totals,
  );
  await settle();
  await failing.hand.finish('ai');
  expect(counted).toEqual(['setup finished: resume']);
});
