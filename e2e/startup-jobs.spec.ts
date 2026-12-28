import type { Page } from '@playwright/test';
import { apiPage, feedOf, inApi, inFeed } from '../src/boards/startup-jobs.fixture';
import { hostBoard } from './board-files';
import { expect, test } from './fixtures';
import { readStore } from './storage';

/** Chooses Sweden in Settings, which has the background read what's there. */
async function chooseSweden(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByRole('button', { name: 'Change countries' }).click();
  // With no profile it's every country, until they say.
  await page.getByRole('option', { name: /^Everywhere/ }).click();
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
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

test('a job with no posting leads to the field for a key, which brings it', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { SE: [] });
  await context.route('https://startup.jobs/feeds/**', (route) =>
    route.fulfill({
      contentType: 'application/rss+xml',
      body: feedOf(inFeed({ title: 'Software Engineer at Kelpline Ports' })),
    }),
  );
  const asked: { key: string | undefined; country: string | null }[] = [];
  const posting = '<h3>Requirements</h3><ul><li>5+ years of experience with Go</li></ul>';
  const one = inApi({ title: 'Software Engineer', description_html: posting });
  await context.route('https://api.startup.jobs/v1/jobs/7012345', (route) =>
    route.fulfill({ json: { data: one } }),
  );
  await context.route('https://api.startup.jobs/v1/jobs?**', (route) => {
    const request = route.request();
    const key = request.headers()['authorization'];
    asked.push({ key, country: new URL(request.url()).searchParams.get('country') });
    return key === 'Bearer sj_harbour'
      ? route.fulfill({ json: apiPage([one]) })
      : route.fulfill({ status: 401, json: {} });
  });
  await chooseSweden(page, extensionId);
  await expect.poll(() => readStore(page, 'fillfree', 'startupJobs')).toEqual(['7012345']);
  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  const jobs = page.getByRole('list', { name: 'Jobs' });
  await jobs.getByRole('link', { name: 'Software Engineer', exact: true }).click();
  await page.getByRole('link', { name: 'Add a Startup Jobs key' }).click();

  await expect(page.getByRole('heading', { name: 'Startup Jobs' })).toBeFocused();
  await expect(page.getByLabel('Your key')).toBeInViewport();
  await page.getByLabel('Your key').fill('sj_old');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByLabel('Your key')).toHaveAccessibleDescription(/didn’t accept this key/);
  await page.getByLabel('Your key').fill('sj_harbour');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Your key is saved. 1 job in your countries')).toBeVisible();
  expect(asked.slice(0, 3)).toEqual([
    { key: 'Bearer sj_old', country: null },
    { key: 'Bearer sj_harbour', country: null },
    { key: 'Bearer sj_harbour', country: 'SE' },
  ]);
  // What it asks for is worked out from its words, which only a page can read as markup.
  expect(await readStore(page, 'fillfree', 'startupJobs', '7012345')).toMatchObject({
    job: { title: 'Software Engineer', asks: { years: 5 } },
  });

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  await expect(jobs.getByRole('link', { name: 'Startup Jobs: Software Engineer' })).toHaveAttribute(
    'href',
    /^https:\/\/startup\.jobs\/.*7012345\?/,
  );
  await jobs.getByRole('link', { name: 'Software Engineer', exact: true }).click();
  await expect(page.getByText('5+ years of experience with Go')).toBeVisible();
});
