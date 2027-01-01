import { type ChangeEvent, createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { showToast, Toasts } from './Toast';
import { saidOnceUndone } from './undone.fixture';
import { splitAtHyphens } from './whole.fixture';

/* fillfree's toasts, said where they show (DESIGN.md section 6). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function region() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Toasts));
  });
  return shown;
}

it('goes with the page that showed it, so an old “Undo” never comes back with the page', async () => {
  // As on the profile step: a line removed, the step left, and the person back on it at once.
  const first = region();
  showToast({ text: 'Removed your phone number.', undo: () => undefined });
  await expect.element(page.getByText('Removed your phone number.')).toBeVisible();
  first.unmount();

  region();
  await new Promise((done) => setTimeout(done, 100));
  expect(document.body.textContent).not.toContain('Removed your phone number.');
  expect(page.getByRole('button', { name: 'Undo' }).elements()).toEqual([]);
});

it('keeps a hyphen-joined word on one line, at every width', async () => {
  region();
  showToast({ text: 'Signed out of Harbour AI. The browser’s built-in AI is in use now.' });
  await expect.element(page.getByText('Signed out', { exact: false })).toBeVisible();

  const split: string[] = [];
  for (let width = 280; width <= 480; width += 1) {
    await page.viewport(width, 896);
    split.push(...splitAtHyphens().map((word) => `${word} at ${String(width)}px`));
  }
  expect(split).toEqual([]);
});

const DONE = 'Next step done.';
const ADDED = 'Next step added.';
const undone: string[] = [];
const up = (text: string) => () => page.getByText(text).elements().length > 0;
const field = () => page.getByRole('textbox', { name: 'Next step' });

/** A field as the pages have one: what's typed is kept in the page's state. */
function Field() {
  const [value, setValue] = useState('');
  return createElement('input', {
    'aria-label': 'Next step',
    value,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setValue(event.target.value);
    },
  });
}

/**
 * The toasts, beside what a page has: a field, an "Edit" that opens it, an "Add" whose act shows
 * its own toast and gives the field back, and a "Show done steps" that opens nothing to write in.
 */
function besidePage() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const focusField = () => {
    field().element().focus();
  };
  const button = (name: string, onClick: () => void) =>
    createElement('button', { key: name, type: 'button', onClick }, name);
  flushSync(() => {
    shown.render(
      createElement('main', null, [
        createElement(Field, { key: 'field' }),
        button('Edit', focusField),
        button('Add', () => {
          showToast({ text: ADDED, undo: () => undefined });
          focusField();
        }),
        button('Show done steps', () => undefined),
        createElement(Toasts, { key: 'toasts' }),
      ]),
    );
  });
}

async function done() {
  showToast({ text: DONE, undo: () => void undone.push('undone') });
  await expect.element(page.getByText(DONE)).toBeVisible();
}

describe('a toast, once the person starts writing something else', () => {
  it('goes as a press opens a field to write in, as “Edit” does', async () => {
    besidePage();
    await done();
    await page.getByRole('button', { name: 'Edit' }).click();
    await expect.element(field()).toHaveFocus();
    await expect.poll(up(DONE)).toBe(false);
  });

  it('goes at something typed or entered in a field outside it, and all of it is kept', async () => {
    besidePage();
    field().element().focus();
    await done();
    await userEvent.keyboard('Moon');
    await expect.poll(up(DONE)).toBe(false);
    await expect.element(field()).toHaveValue('Moon');

    await done();
    await userEvent.keyboard('{Enter}');
    await expect.poll(up(DONE)).toBe(false);
  });

  it('stays as they look about: a press that opens nothing to write in, Tab into a field, the arrows, Escape, a shortcut held, the pointer passing', async () => {
    besidePage();
    await done();
    await page.getByRole('button', { name: 'Show done steps' }).click();
    await userEvent.keyboard('{Shift>}{Tab}{Tab}{Tab}{/Shift}');
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Escape}{Control>}c{/Control}');
    await page.getByRole('button', { name: 'Edit' }).hover();
    await new Promise((settled) => setTimeout(settled, 100));
    expect(up(DONE)()).toBe(true);
  });

  it('keeps the toast the new act shows, though that act gives the field back', async () => {
    besidePage();
    await done();
    await page.getByRole('button', { name: 'Add' }).click();
    await expect.element(field()).toHaveFocus();
    await expect.element(page.getByText(ADDED)).toBeVisible();
    expect(up(DONE)()).toBe(false);
  });

  it('takes a press on its own “Undo” as its own', async () => {
    undone.length = 0;
    besidePage();
    await done();
    await page.getByRole('button', { name: 'Undo' }).click();
    expect(undone).toEqual(['undone']);
    await expect.poll(up(DONE)).toBe(false);
  });
});

describe('an undo', () => {
  const deleted = (undo: () => unknown, back?: string) => {
    showToast({
      text: 'Story deleted.',
      undo: () => void undo(),
      ...(back === undefined ? {} : { back }),
    });
  };
  const undoIt = async () => {
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
  };

  it('is said once it’s done, in the words the act gave, then goes', async () => {
    besidePage();
    deleted(() => undefined, 'It’s back.');
    await undoIt();
    await expect.element(page.getByText('It’s back.')).toBeVisible();
    expect(up('Story deleted.')()).toBe(false);
    await expect.poll(up('It’s back.'), { timeout: 4_000 }).toBe(false);
  });

  it('is “Undone.” where the act gave none', async () => {
    besidePage();
    deleted(() => undefined);
    await undoIt();
    await expect.element(page.getByText('Undone.')).toBeVisible();
  });

  it('isn’t said on the page after, where they left as it was undone', async () => {
    besidePage();
    deleted(() => undefined, 'It’s back.');
    await undoIt();
    root?.unmount();
    document.body.replaceChildren();
    besidePage();
    await new Promise((done) => setTimeout(done, 200));
    expect(up('It’s back.')()).toBe(false);
  });

  it('leaves what the undo says of itself, where it couldn’t be done', async () => {
    besidePage();
    deleted(() => {
      showToast({ text: 'fillfree couldn’t put the story back.' });
    }, 'It’s back.');
    await undoIt();
    await expect.element(page.getByText('fillfree couldn’t put the story back.')).toBeVisible();
    await new Promise((done) => setTimeout(done, 200));
    expect(up('It’s back.')()).toBe(false);
  });

  it('isn’t said where it couldn’t be done, and the toast goes all the same', async () => {
    besidePage();
    showToast({
      text: 'Story deleted.',
      undo: () => Promise.reject<undefined>(new Error('Full.')),
    });
    await undoIt();
    await expect.poll(up('Story deleted.')).toBe(false);
    await new Promise((done) => setTimeout(done, 200));
    expect(up('Undone.')()).toBe(false);
  });

  it('isn’t said where nothing was undone after all, as where what it’s for has gone', async () => {
    besidePage();
    showToast({
      text: 'Story deleted.',
      undo: () => Promise.resolve(false as const),
      back: 'It’s back.',
    });
    expect(await saidOnceUndone()).toBe('');
  });

  it('brings back nothing said before it: a toast takes the last one’s place for good', async () => {
    besidePage();
    showToast({ text: 'Story kept.' });
    await expect.element(page.getByText('Story kept.')).toBeVisible();
    deleted(() => undefined);
    await undoIt();
    await expect.element(page.getByText('Undone.')).toBeVisible();
    await expect.poll(up('Undone.'), { timeout: 4_000 }).toBe(false);
    expect(up('Story kept.')()).toBe(false);
  });

  it('gives the focus back to where it was once it’s said', async () => {
    besidePage();
    const more = page.getByRole('button', { name: 'Show done steps' });
    await more.click();
    deleted(() => undefined, 'It’s back.');
    await undoIt();
    await expect.element(page.getByText('It’s back.')).toBeVisible();
    await expect.poll(up('It’s back.'), { timeout: 4_000 }).toBe(false);
    await expect.element(more).toHaveFocus();
  });
});

it('sets a marked part of its words on the highlighter, swept in, and reads them once', async () => {
  besidePage();
  showToast({ text: 'Moved to Offer.', marked: 'Offer', undo: () => undefined });
  const words = page.getByText('Moved to Offer.');
  await expect.element(words).toBeVisible();
  const marked = words.element().querySelector('[data-sweep]');
  expect(marked?.textContent).toBe('Offer');
  expect(words.element().textContent).toBe('Moved to Offer.');
});
