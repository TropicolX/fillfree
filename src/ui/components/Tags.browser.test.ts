import { createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from 'react-aria-components';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { RemovableTags } from './Tags';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(tags: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(tags);
}

const ITEMS = [
  { id: 'skill-0', name: 'Radar' },
  { id: 'skill-1', name: 'Tide tables' },
];

describe('removable tags', () => {
  it('names each remove button once, for its tag, and removes that tag', async () => {
    const onRemove = vi.fn();
    show(createElement(RemovableTags, { label: 'Skills', items: ITEMS, onRemove }));
    const remove = page.getByRole('button', { name: 'Remove Tide tables', exact: true });
    await expect.element(remove).toBeVisible();
    await userEvent.click(remove);
    expect(onRemove).toHaveBeenCalledWith(new Set(['skill-1']));
  });

  it('names the button in English in a browser set to another language', async () => {
    show(
      createElement(I18nProvider, {
        locale: 'fr-FR',
        children: createElement(RemovableTags, {
          label: 'Skills',
          items: ITEMS,
          onRemove: vi.fn(),
        }),
      }),
    );
    await expect
      .element(page.getByRole('button', { name: 'Remove Radar', exact: true }))
      .toBeVisible();
  });
});
