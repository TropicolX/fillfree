import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';
import { ComboBox } from './ComboBox';
import { Field } from './Field';
import { Select } from './Select';

/*
 * An error fillfree puts under a field, in a form: the same can be sent again as it is, as where a
 * site that was down is up again. The browser would hold back a form with a field it's told is
 * invalid, and say nothing.
 */

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const error = 'fillfree couldn’t reach it. Try again.';
const options = [{ id: 'kelpwick', label: 'Kelpwick' }];
const fields: [string, ReactNode][] = [
  ['a text field', createElement(Field, { label: 'Town', defaultValue: 'Kelpwick', error })],
  ['a select', createElement(Select, { label: 'Town', defaultValue: 'kelpwick', options, error })],
  ['a combo box', createElement(ComboBox, { label: 'Town', options, error })],
];

it.each(fields)('%s with an error can be sent again as it is', async (_, field) => {
  let sent = 0;
  root = createRoot(document.body.appendChild(document.createElement('main')));
  const here = root;
  const onSubmit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    sent += 1;
  };
  flushSync(() => {
    here.render(
      createElement(
        'form',
        { onSubmit },
        field,
        createElement(Button, { type: 'submit', variant: 'primary', children: 'Add' }),
      ),
    );
  });
  await expect.element(page.getByText(error)).toBeVisible();
  await userEvent.click(page.getByRole('button', { name: 'Add' }));
  expect(sent).toBe(1);
});
