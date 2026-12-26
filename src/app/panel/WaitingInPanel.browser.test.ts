import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { panel, settled } from './application-world';

/* The side panel while the page beside it loads, and then while that page draws its form. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FORM_ADDRESS = 'https://jobs.lever.co/practice-studio/1/apply';

it('waits for the page, then for its form, with nothing to press till it’s known there’s none', async () => {
  const { app, world } = panel([]);
  world.beside = { is: 'loading', tabId: 7 };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: app,
        onAddResume: () => undefined,
        notice: () => createElement('p', null, 'Finish setting up'),
      }),
    );
  });
  const status = page.getByRole('status');
  await expect.element(status).toHaveTextContent('Waiting for this page to load…');
  const presses = () => page.getByRole('main').getByRole('button').elements();
  expect(presses()).toEqual([]);
  expect(page.getByText('Finish setting up').elements()).toEqual([]);

  // Opened from the Jobs page, the job is named meanwhile.
  expect(page.getByRole('heading', { level: 1 }).elements()).toEqual([]);
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: FORM_ADDRESS };
  world.beside = { is: 'loading', tabId: 7, job };
  world.changed();
  await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Harbour Pilot');
  await expect.element(page.getByText(/^Opening\s·\sPractice Studio$/)).toBeInTheDocument();
  await expect.element(status).toHaveTextContent('Waiting for this page to load…');
  expect(presses()).toEqual([]);

  world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: 'Harbour Pilot at Practice Studio',
    fields: [],
    address: FORM_ADDRESS,
  };
  world.changed();
  await expect.element(status).toHaveTextContent('Waiting for the form to load…');
  await expect
    .element(page.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Harbour Pilot at Practice Studio');
  expect(presses()).toEqual([]);

  // Its last look finds none: now it says so, with the way to look again.
  while (world.waiting.length > 0) {
    world.waiting.shift()?.();
    await settled();
  }
  await expect
    .element(status)
    .toHaveTextContent(
      'No form on this page yet. Open the application itself and fillfree will read it.',
    );
  await expect.element(page.getByRole('button', { name: 'Read the page again' })).toBeVisible();
});
