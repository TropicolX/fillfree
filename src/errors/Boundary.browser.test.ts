import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { Shell } from '../app/Shell';
import { ROUTES, type Route } from '../app/router';
import { PanelSaid } from '../app/SidePanel';
import { Boundary } from './Boundary';
import { expectReportIt } from './report-it.fixture';

/* What's said where a page's own code fails, in its place, with the rest still there to use. */

let root: Root | undefined;

beforeEach(() => {
  // React and fillfree's own log say what failed, as they should: only not in the tests' output.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
  vi.restoreAllMocks();
});

const draw = (shown: Parameters<Root['render']>[0]) => {
  const host = document.createElement('div');
  document.body.append(host);
  const made = createRoot(host);
  root = made;
  flushSync(() => {
    made.render(shown);
  });
};

/** A page whose code fails as it's drawn. */
function Broken({ with: error }: { with: Error }): never {
  throw error;
}

const broken = (error: Error, updated = false) =>
  createElement(
    Boundary,
    { step: 'documents', updated: () => updated, children: null },
    createElement(Broken, { with: error }),
  );

describe('a page whose own code fails', () => {
  it('says so, with the way to load it again and its code', async () => {
    draw(broken(new TypeError('x is undefined')));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree stopped working here.fillfree hasn’t deleted anything.');
    await expect.element(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expectReportIt('E705', 'documents');
  });

  it.each([
    'Failed to fetch dynamically imported module: chrome-extension://abc/chunks/Documents.js',
    'error loading dynamically imported module: moz-extension://abc/chunks/Documents.js',
  ])('says it didn’t load where its code never came: “%s”', async (message) => {
    draw(broken(new TypeError(message)));
    await expect.element(page.getByRole('alert')).toMatchTextContent(/^This page didn’t load\./);
    await expectReportIt('E706', 'documents');
  });

  it('says fillfree was updated where it was under it, which is no fault of its own', async () => {
    draw(broken(new TypeError('Extension context invalidated.'), true));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree was updated.This page is from before it. Reload it to carry on.',
      );
    await expect.element(page.getByRole('link', { name: 'Report it' })).not.toBeInTheDocument();
  });

  it('knows it was by the browser having cut the page off from fillfree', async () => {
    vi.stubGlobal('chrome', { runtime: {} });
    try {
      draw(
        createElement(
          Boundary,
          { step: 'documents', children: null },
          createElement(Broken, { with: new TypeError('x is undefined') }),
        ),
      );
      await expect.element(page.getByRole('alert')).toMatchTextContent(/^fillfree was updated\./);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('says it under the side panel’s header, once what ran there has been ended', async () => {
    const onFail = vi.fn();
    draw(
      createElement(
        Boundary,
        {
          step: 'form',
          around: (said) => createElement(PanelSaid, null, said),
          onFail,
          children: null,
        },
        createElement(Broken, { with: new Error('No.') }),
      ),
    );
    expect(onFail).toHaveBeenCalledOnce();
    await expect
      .element(page.getByRole('main').getByRole('alert'))
      .toMatchTextContent(/^fillfree stopped working here\./);
    await expect.element(page.getByRole('button', { name: 'Dashboard' })).toBeVisible();
  });

  it('takes its own page alone: the rail still goes to the others, and they work', async () => {
    const pages = Object.fromEntries(
      ROUTES.map((each) => [
        each,
        each === 'documents'
          ? createElement(Broken, { with: new Error('No.') })
          : createElement('p', null, `The ${each} page`),
      ]),
    ) as Record<Route, React.ReactNode>;
    location.hash = '#/documents';
    draw(createElement(Shell, { pages }));
    await expect.element(page.getByRole('heading', { level: 1, name: 'Documents' })).toBeVisible();
    await expect
      .element(page.getByRole('heading', { name: 'fillfree stopped working here.' }))
      .toBeVisible();

    await page.getByRole('link', { name: 'Stories' }).click();
    await expect.element(page.getByText('The stories page')).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });
});
