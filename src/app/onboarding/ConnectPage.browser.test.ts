import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Made } from '../../ai/first-to-answer';
import type { ModelChoice } from '../../ai/models';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Field } from '../../ui/components/Field';
import type { Ending } from '../ai-sign-in/way-in';
import { LARK, led } from '../ai-sign-in/way-in.fixture';
import { ConnectPage } from './ConnectPage';

/*
 * Connecting an AI by what's typed: the field that's wrong says so and has the keyboard, a model is
 * picked on the step that waits for it, and how it ended is where the card was.
 */

let root: Root | undefined;
afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

const REFUSED: Ending = {
  ...{ title: 'They didn’t accept this key.', body: 'Check it.', onField: true, ways: [] },
};
const BUSY: Ending = {
  title: 'The model is busy.',
  body: 'Try again in a minute.',
  code: 'E999',
  ways: [
    { does: 'again', words: 'Try again' },
    { does: 'model', words: 'Pick another model' },
    { does: 'edit', words: 'Paste another key' },
    { does: 'elsewhere', words: 'Pick another way' },
  ],
};
const MODELS: readonly ModelChoice[] = [
  { id: 'lark-1', name: 'Lark 1' },
  { id: 'wren-2', name: 'Wren 2' },
];

async function show() {
  await page.viewport(1_280, 900);
  const going = led();
  const came: Made[] = [];
  const did = { unpicked: 0, elsewhere: 0 };
  function Typed() {
    const [key, setKey] = useState('');
    return createElement(ConnectPage, {
      ...{ bar: null, own: undefined, resume: { status: 'empty' as const } },
      ...{ title: 'connect Lark.', lead: 'Paste a key.', find: 'Find my models', isOnline: false },
      connections: { list: () => Promise.resolve([]), save: () => Promise.resolve() },
      onConnected: (made) => came.push(made),
      onElsewhere: () => {
        did.elsewhere += 1;
      },
      wayFrom: () =>
        key === ''
          ? undefined
          : {
              ...going.way,
              unpick: () => {
                did.unpicked += 1;
              },
            },
      children: ({ refused, onEdited }) =>
        createElement(Field, {
          label: 'Key',
          value: key,
          onChange: (value: string) => {
            setKey(value);
            onEdited();
          },
          ...(refused === undefined ? {} : { error: refused }),
        }),
    });
  }
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const here = root;
  flushSync(() => {
    here.render(createElement(Typed));
  });
  return { ...going, came, did };
}

const key = () => page.getByLabelText('Key', { exact: true });
const press = (name: string) => userEvent.click(page.getByRole('button', { name, exact: true }));
const title = () => page.getByRole('heading', { level: 1 });

describe('connecting an AI by what’s typed', () => {
  it('goes on “Enter” in the field, and tries nothing till there’s something to', async () => {
    const it = await show();
    await press('Find my models');
    expect(it.tries).toHaveLength(0);
    await userEvent.fill(key(), 'a-key');
    await userEvent.keyboard('{Enter}');
    await expect.element(title()).toHaveTextContent('sign in.');
    await expect.element(key()).not.toBeInTheDocument();
    it.finish();
    await expect.poll(() => it.came).toEqual([{ connection: LARK }]);
  });

  it('says what’s wrong with it on its field, as typed, with the keyboard there, till it’s changed', async () => {
    const it = await show();
    await userEvent.fill(key(), 'a-key');
    await press('Find my models');
    it.fail(REFUSED, 'auth');
    await expect.element(key()).toHaveAttribute('aria-invalid', 'true');
    await expect.element(key()).toHaveValue('a-key');
    await expect.element(key()).toHaveFocus();
    await expect
      .element(key())
      .toHaveAccessibleDescription('They didn’t accept this key. Check it.');
    // Heard with the field: said beside it too, it would be read out twice.
    const words = page.getByText('They didn’t accept this key.', { exact: false });
    expect(words.elements()).toHaveLength(1);
    // The same one can be tried again, as where it’s only been let in since.
    await press('Find my models');
    await expect.poll(() => it.tries.length).toBe(2);
    it.fail(REFUSED, 'auth');
    await expect.element(key()).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(key(), '2');
    await expect.element(key()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('stops as the page is left, so an answer that comes later brings nobody back', async () => {
    const it = await show();
    await userEvent.fill(key(), 'a-key');
    await press('Find my models');
    root?.unmount();
    expect(it.tries[0]?.options.signal.aborted).toBe(true);
    it.finish();
    await new Promise((done) => setTimeout(done, 50));
    expect(it.came).toEqual([]);
  });

  it('has a model picked on the step that waits for it, and says to where none is', async () => {
    const it = await show();
    await userEvent.fill(key(), 'a-key');
    await press('Find my models');
    it.at(1);
    const picked = it.tries[0]?.options.choose(MODELS);
    await press('Use this model');
    await expect.element(page.getByText('Pick a model first.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: /Model/ })).toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: /Model/ }));
    await userEvent.click(page.getByRole('option', { name: 'Wren 2' }));
    await expect.element(page.getByText('Pick a model first.')).not.toBeInTheDocument();
    await press('Use this model');
    expect(await picked).toEqual(MODELS[1]);
  });

  it('starts from the model they picked before, where that one didn’t answer', async () => {
    const it = await show();
    await userEvent.fill(key(), 'a-key');
    await press('Find my models');
    it.at(1);
    const picked = it.tries[0]?.options.choose(MODELS, MODELS[1]);
    await press('Use this model');
    expect(await picked).toEqual(MODELS[1]);
  });

  it('ends where the card was, with each way on doing what it says', async () => {
    const it = await show();
    await userEvent.fill(key(), 'a-key');
    await press('Find my models');
    const ends = async () => {
      it.fail(BUSY);
      await expect.element(page.getByRole('main').getByText('The model is busy.')).toBeVisible();
      await expect.element(key()).not.toBeInTheDocument();
    };
    await ends();
    await press('Try again');
    await expect.poll(() => it.tries.length).toBe(2);
    expect(it.did.unpicked).toBe(0);
    await ends();
    await press('Pick another model');
    await expect.poll(() => it.tries.length).toBe(3);
    expect(it.did.unpicked).toBe(1);
    await ends();
    await press('Pick another way');
    expect(it.did.elsewhere).toBe(1);
    // What they typed is still there to put right.
    await press('Paste another key');
    await expect.element(key()).toHaveValue('a-key');
  });
});
