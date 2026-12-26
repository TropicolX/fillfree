import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { OpenedPage } from './OpenedPage';
import { field, panel, settled } from './application-world';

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

it('asks for the site itself under the job, and reads its form once it’s allowed', async () => {
  const { app, world } = panel([]);
  const address = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address };
  world.beside = { is: 'opened', tabId: 7, job, hidden: true, allow: address };
  const asked: string[] = [];
  const answers = [false, true];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(SidePanel, {
      application: app,
      onAddResume: () => undefined,
      onAllowSite: (site: string) => {
        asked.push(site);
        const yes = answers.shift() === true;
        if (yes) {
          world.beside = {
            is: 'application',
            tabId: 7,
            frame: 'top',
            title: 'Harbour Pilot at Practice Studio',
            fields: [field('email', 'Email')],
            address,
          };
        }
        return Promise.resolve(yes);
      },
    }),
  );
  await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Harbour Pilot');
  await expect
    .element(page.getByRole('heading', { level: 2 }))
    .toHaveTextContent('allow fillfree here.');
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent(
      'Once you allow careers.practice-studio.example, fillfree can read the form there. You can take it back in Settings.',
    );

  const allow = page.getByRole('button', { name: 'Allow this site' });
  await allow.click();
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent(
      'You didn’t allow careers.practice-studio.example, so fillfree hasn’t read the form there. To fill it, try again and say yes when your browser asks.',
    );

  await allow.click();
  await expect.element(page.getByText(/^On this page/)).toBeInTheDocument();
  await expect.element(page.getByRole('status').first()).toMatchTextContent(/^Ready to fill/);
  expect(asked).toEqual([address, address]);
});

it('sends them to the icon in each browser’s way, as Firefox’s closes an open sidebar', async () => {
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: FORM_ADDRESS };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const onAllow = () => Promise.resolve(true);
  root.render(createElement(OpenedPage, { job, hidden: true, onAllow, build: 'firefox' }));
  await expect.element(page.getByText(/^Once you see the form, close this sidebar/)).toBeVisible();
  root.render(createElement(OpenedPage, { job, hidden: true, onAllow, build: 'edge' }));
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
    title: 'Night Pilot at Practice Studio',
    fields: [],
    address: FORM_ADDRESS,
  };
  world.changed();
  await expect.element(status).toHaveTextContent('Waiting for the form to load…');
  await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Night Pilot');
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
