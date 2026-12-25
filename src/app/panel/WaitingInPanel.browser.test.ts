import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { OpenedPage } from './OpenedPage';
import { panel, settled } from './application-world';

/* The side panel while the page beside it loads, and then while that page draws its form. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FORM_ADDRESS = 'https://jobs.lever.co/practice-studio/1/apply';

it('says what gets fillfree reading, under the job, where the page opened has no form it can read', async () => {
  const { app, world } = panel([]);
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: FORM_ADDRESS };
  world.beside = { is: 'opened', tabId: 7, job, hidden: true };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(SidePanel, {
      application: app,
      onAddResume: () => undefined,
      notice: () => createElement('p', null, 'Finish setting up'),
    }),
  );
  await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Harbour Pilot');
  await expect.element(page.getByText(/^Opened\s·\sPractice Studio$/)).toBeInTheDocument();
  await expect
    .element(page.getByRole('heading', { level: 2 }))
    .toHaveTextContent('fillfree isn’t allowed here yet.');
  await expect.element(page.getByText(/^Once you see the form, click/)).toBeInTheDocument();
  // Nothing beside it: they're on their way to a form.
  expect(page.getByText('Finish setting up').elements()).toEqual([]);
  expect(page.getByRole('link').elements()).toEqual([]);

  world.beside = { is: 'opened', tabId: 7, job, hidden: false };
  world.changed();
  await expect
    .element(page.getByRole('heading', { level: 2 }))
    .toHaveTextContent('no form on this page.');

  // A form drawn there since, in a frame of its own, is read.
  world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: 'Harbour Pilot at Practice Studio',
    fields: [],
    address: FORM_ADDRESS,
  };
  world.changed({ tabId: 8, frame: 'board' });
  await settled();
  expect(page.getByRole('heading', { name: 'no form on this page.' }).elements()).toHaveLength(1);
  world.changed({ tabId: 7, frame: 'board' });
  await expect.element(page.getByText('Waiting for the form to load…')).toBeInTheDocument();
});

it('sends them to the icon in each browser’s way, as Firefox’s closes an open sidebar', async () => {
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: FORM_ADDRESS };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(createElement(OpenedPage, { job, hidden: true, build: 'firefox' }));
  await expect.element(page.getByText(/^Once you see the form, close this sidebar/)).toBeVisible();
  root.render(createElement(OpenedPage, { job, hidden: true, build: 'edge' }));
  await expect
    .element(page.getByText(/^Once you see the form, click fillfree’s icon/))
    .toBeVisible();
});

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
