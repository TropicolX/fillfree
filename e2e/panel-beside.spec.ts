import type { Page, Worker } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { EMPLOYER_FORM } from './sites';
import { putRecord } from './storage';
import { answerYes, PRESSABLE_ICON, pressIcon } from './toolbar';

/* The side panel opens with the page a press leads to, so nobody opens it from the toolbar too. */

const LISTING = 'https://jobs.lever.co/practice-studio/1';
const job = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'practice-studio/1',
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: LISTING,
  application: { state: 'unknown' },
  alsoOn: [],
};

/** How many side panels are open: a browser shows them in no tab a test could look at. */
const panels = (worker: Worker) =>
  worker.evaluate(
    async () =>
      (
        await chrome.runtime.getContexts({
          contextTypes: [chrome.runtime.ContextType.SIDE_PANEL],
        })
      ).length,
  );

const openAt = async (page: Page, extensionId: string, hash: string) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html${hash}`);
  // Written past Dexie, which its live reads don't hear of.
  await page.reload();
};

test.beforeEach(async ({ context, page, extensionId }) => {
  await context.route('https://jobs.lever.co/**', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Harbour Pilot</h1>' }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
});

for (const how of ['a click', 'the Enter key'] as const) {
  test(`“Apply” opens the side panel with the job’s page, by ${how}`, async ({
    context,
    page,
    extensionId,
    serviceWorker,
  }) => {
    await putRecord(page, 'fillfree', 'jobs', job);
    await openAt(page, extensionId, '#/jobs');
    const apply = page.getByRole('link', { name: 'Apply: Harbour Pilot' }).first();
    await expect(apply).toBeVisible();
    expect(await panels(serviceWorker)).toBe(0);

    const opened = context.waitForEvent('page');
    if (how === 'a click') await apply.click();
    else await apply.press('Enter');

    await expect((await opened).getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
    await expect.poll(() => panels(serviceWorker)).toBe(1);
  });
}

test('names the job “Apply” was pressed for, while its page is still on its way', async ({
  context,
  page,
  extensionId,
}) => {
  let send: () => void = () => undefined;
  const sent = new Promise<void>((done) => {
    send = done;
  });
  await context.route('https://jobs.lever.co/**', async (route) => {
    await sent;
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<title>Practice Studio - Harbour Pilot</title><form><label>Full name <input></label></form>',
    });
  });
  await putRecord(page, 'fillfree', 'jobs', job);
  // The panel's page in a tab of the same window: the panel itself is in no tab a test can read.
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.bringToFront();
  await openAt(page, extensionId, '#/jobs');

  await page.getByRole('link', { name: 'Apply: Harbour Pilot' }).first().click();

  const heading = panel.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Harbour Pilot');
  await expect(panel.getByText('Opening')).toHaveText(/^Opening\s·\sPractice Studio$/);
  await expect(panel.getByText('Waiting for this page to load…')).toBeVisible();

  send();
  await expect(panel.getByText('On this page')).toHaveText(/^On this page\s·\sPractice Studio$/);
  await expect(heading).toHaveText('Harbour Pilot');
  await expect(panel.getByText('Opening')).toHaveCount(0);
});

test.describe('on a site fillfree isn’t allowed on', () => {
  test.use({ browserArgs: PRESSABLE_ICON });

  test('keeps the job’s name once its page has loaded, and asks for the site there to read its form', async ({
    context,
    page,
    extensionId,
  }) => {
    const body = await readFile(resolve(import.meta.dirname, 'sites', EMPLOYER_FORM.file), 'utf8');
    await context.route(`${EMPLOYER_FORM.origin}/**`, (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body }),
    );
    await putRecord(page, 'fillfree', 'jobs', {
      ...job,
      application: {
        state: 'found',
        // A board whose form's address isn't made from its posting: "Apply" goes to the one kept.
        posting: { board: 'workday', company: 'practice-studio', job: '1', applying: true },
        address: EMPLOYER_FORM.address,
        from: 'lookup',
        at: 1,
      },
    });
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.bringToFront();
    await openAt(page, extensionId, '#/jobs');

    await page.getByRole('link', { name: 'Apply: Harbour Pilot' }).first().click();

    await expect(panel.getByText('Opened')).toHaveText(/^Opened\s·\sPractice Studio$/);
    await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Harbour Pilot');
    // Asked with nothing pressed: the browser keeps the page's address, so for the site "Apply"
    // went to.
    await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await expect(
      panel.getByText(
        'Once you allow careers.practice-studio.example, fillfree can read the form there. You can take it back in Settings.',
      ),
    ).toBeVisible();

    // A test can't answer the browser's prompt. The panel's ask is answered yes, and the icon's
    // press, which changes nothing it says, is what lets fillfree's script into the page.
    await answerYes(panel);
    await pressIcon(context, extensionId, EMPLOYER_FORM.address);
    await panel.getByRole('button', { name: 'Allow this site' }).click();
    await expect(panel.getByText('On this page')).toBeVisible();
  });
});

test('“Go to it” opens the side panel in the window its form is in', async ({
  page,
  extensionId,
  serviceWorker,
}) => {
  const place = await serviceWorker.evaluate(async (url) => {
    const window = await chrome.windows.create({ url, focused: false });
    const [tab] = window?.tabs ?? [];
    const at = { windowId: window?.id ?? -1, tabId: tab?.id ?? -1 };
    await chrome.storage.session.set({
      queueWindow: { windowId: at.windowId, tabIds: [at.tabId] },
    });
    return at;
  }, LISTING);
  await putRecord(page, 'fillfree', 'queue', {
    id: 'queued-1',
    createdAt: 1,
    updatedAt: 1,
    address: LISTING,
    title: 'Harbour Pilot',
    state: 'paused',
    why: 'bot-check',
    ...place,
  });
  await openAt(page, extensionId, '#/applications');

  await page.getByRole('button', { name: 'Go to it: Harbour Pilot' }).click();

  await expect.poll(() => panels(serviceWorker)).toBe(1);
  const inFront = await serviceWorker.evaluate(
    async (tabId) => (await chrome.tabs.get(tabId)).active,
    place.tabId,
  );
  expect(inFront).toBe(true);
});
