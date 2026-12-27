import type { Page } from '@playwright/test';
import { apiPage, feedOf, inApi, inFeed } from '../src/boards/startup-jobs.fixture';
import { hostBoard } from './board-files';
import { expect, test } from './fixtures';
import { readStore } from './storage';

/** Chooses Sweden in Settings, which has the background read what's there. */
async function chooseSweden(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByRole('button', { name: 'Choose countries' }).click();
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

/** Keeps their key for its API where the extension does, in a store no one has opened yet. */
async function keepKey(page: Page, value: string) {
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        // Dexie's version 1 is the browser's 10.
        const opening = indexedDB.open('fillfree-secrets', 10);
        opening.onupgradeneeded = () => {
          opening.result.createObjectStore('secrets', { keyPath: 'name' });
        };
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const writing = opening.result.transaction('secrets', 'readwrite');
          writing.objectStore('secrets').put({ name: 'startup-jobs:api-key', value });
          writing.oncomplete = () => {
            opening.result.close();
            resolve();
          };
        };
      }),
    value,
  );
}

test('the background reads Startup Jobs’ feed for the countries chosen', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { SE: [] });
  await context.route('https://startup.jobs/feeds/**', (route) =>
    route.fulfill({
      contentType: 'application/rss+xml',
      body: feedOf(
        inFeed({ title: 'Software Engineer at Kelpline Ports' }),
        inFeed({
          title: 'Backend Engineer at Harbour Ferries',
          link: 'https://startup.jobs/backend-engineer-harbour-ferries-7012346',
          end: 'Kiel, Germany',
        }),
      ),
    }),
  );
  await chooseSweden(page, extensionId);
  await expect.poll(() => readStore(page, 'fillfree', 'startupJobs')).toEqual(['7012345']);
  expect(await readStore(page, 'fillfree', 'startupJobs', '7012345')).toMatchObject({
    employer: { company: 'Kelpline Ports' },
    job: { title: 'Software Engineer', countries: ['SE'] },
  });
});

test('with their own key, the background reads its API, and the page a job’s posting', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { SE: [] });
  const asked: { key: string | undefined; country: string | null }[] = [];
  const posting = '<h3>Requirements</h3><ul><li>5+ years of experience with Go</li></ul>';
  const one = inApi({ title: 'Software Engineer', description_html: posting });
  await context.route('https://api.startup.jobs/v1/jobs/7012345', (route) =>
    route.fulfill({ json: { data: one } }),
  );
  await context.route('https://api.startup.jobs/v1/jobs?**', (route) => {
    const request = route.request();
    asked.push({
      key: request.headers()['authorization'],
      country: new URL(request.url()).searchParams.get('country'),
    });
    return route.fulfill({ json: apiPage([one]) });
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await keepKey(page, 'sj_harbour');
  await chooseSweden(page, extensionId);
  await expect.poll(() => readStore(page, 'fillfree', 'startupJobs')).toEqual(['7012345']);
  expect(asked[0]).toEqual({ key: 'Bearer sj_harbour', country: 'SE' });
  // What it asks for is worked out from its words, which only a page can read as markup.
  expect(await readStore(page, 'fillfree', 'startupJobs', '7012345')).toMatchObject({
    job: { title: 'Software Engineer', asks: { years: 5 } },
  });

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  const jobs = page.getByRole('list', { name: 'Jobs' });
  await expect(jobs.getByRole('link', { name: 'Startup Jobs: Software Engineer' })).toHaveAttribute(
    'href',
    /^https:\/\/startup\.jobs\/.*7012345\?/,
  );
  await jobs.getByRole('link', { name: 'Software Engineer', exact: true }).click();
  await expect(page.getByText('5+ years of experience with Go')).toBeVisible();
});
