import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('removable tags', () => {
  it('names each remove button once, for its tag, and removes that tag', async () => {
    const onRemove = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(RemovableTags, {
        label: 'Skills',
        items: [
          { id: 'skill-0', name: 'Radar' },
          { id: 'skill-1', name: 'Tide tables' },
        ],
        onRemove,
      }),
    );
    const remove = page.getByRole('button', { name: 'Remove Tide tables', exact: true });
    await expect.element(remove).toBeVisible();
    await userEvent.click(remove);
    expect(onRemove).toHaveBeenCalledWith(new Set(['skill-1']));
  });
});
