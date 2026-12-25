import type { Page, Worker } from '@playwright/test';
import { expect, test } from './fixtures';
import { ASHBY, askPage, GREENHOUSE, LEVER, openStandIn, type StandIn, WORKDAY } from './sites';
import { putRecord, readStore } from './storage';

/*
 * An application the person sends themselves on a board's stand-in (SPEC 4.11): their own press
 * of its send, then the page, or the one the tab moves to, saying it went. fillfree's script
 * hears the press and the page's words, and the tracker keeps the application at Applied, sent
 * by them. The real extension, its script on the page and its background.
 */

/** Every application the tracker keeps, read from one of fillfree's pages. */
async function recordsOn(page: Page): Promise<Record<string, unknown>[]> {
  const keys = ((await readStore(page, 'fillfree', 'records')) ?? []) as string[];
  return Promise.all(
    keys.map(async (key) => (await readStore(page, 'fillfree', 'records', key)) as never),
  );
}

/** Opens a stand-in in a tab of its own, once fillfree's script there answers. */
async function openForm(page: Page, worker: Worker, site: StandIn): Promise<Page> {
  const job = await page.context().newPage();
  await openStandIn(job, site);
  await expect
    .poll(() => askPage(worker, site, 'readSent').catch(() => undefined))
    .toMatchObject({ ok: true });
  return job;
}

/** Sends the application on a stand-in as a person does: the page's own button, pressed. */
async function sendByHand(job: Page, site: StandIn): Promise<void> {
  if (site === GREENHOUSE) {
    // Its checks on the questions left empty aren't what's tested here.
    await job.evaluate(() => {
      (document.getElementById('application-form') as HTMLFormElement).noValidate = true;
    });
    await job.getByLabel('First Name').fill('Alex');
    await job.getByRole('button', { name: 'Submit application' }).click();
  } else if (site === LEVER) {
    await job.getByRole('button', { name: 'Submit application' }).click();
  } else if (site === ASHBY) {
    await job.getByRole('button', { name: 'Submit Application' }).click();
  } else {
    const submit = job.getByRole('button', { name: 'Submit', exact: true });
    while (!(await submit.isVisible())) {
      await job.getByRole('button', { name: 'Save and Continue' }).click();
    }
    await submit.click();
  }
}

/** What each stand-in's page says once it went. */
const WENT: [StandIn, string][] = [
  [GREENHOUSE, 'Your application has been submitted.'],
  [LEVER, 'Application submitted!'],
  [ASHBY, 'Thank you for applying'],
  [WORKDAY, 'Application Submitted'],
];

test('an application sent by hand on Greenhouse, Lever, Ashby or Workday is kept at Applied, sent by them, with what its form held', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);

  for (const [site, words] of WENT) {
    const job = await openForm(page, serviceWorker, site);
    await sendByHand(job, site);
    // Lever's on the page the tab moves to, the rest in the form's place.
    await expect(job.getByRole('heading', { name: words })).toBeVisible();
  }

  await expect.poll(async () => (await recordsOn(page)).length).toBe(4);
  const records = await recordsOn(page);
  for (const [site] of WENT) {
    expect(records).toContainEqual(
      expect.objectContaining({
        address: site.address,
        title: expect.stringMatching(/\S/),
        stage: 'applied',
        sentAt: expect.any(Number),
        sentBy: 'person',
      }),
    );
  }
  // With what its form held at the press: the name typed on Greenhouse's.
  expect(records.find(({ address }) => address === GREENHOUSE.address)).toMatchObject({
    answers: expect.arrayContaining([{ question: 'First Name', answer: 'Alex' }]),
  });
});

test('a job saved from its posting moves to Applied once its form is sent by hand', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  const posting = LEVER.address.replace(/\/apply$/, '');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', {
    id: 'r1',
    createdAt: 1,
    updatedAt: 1,
    address: posting,
    title: 'Harbour Pilot',
    stage: 'saved',
    moves: [],
    documents: [],
    answers: [],
    notes: '',
    steps: [],
    contacts: [],
  });

  const job = await openForm(page, serviceWorker, LEVER);
  await sendByHand(job, LEVER);
  await expect(job.getByRole('heading', { name: 'Application submitted!' })).toBeVisible();

  await expect
    .poll(() => readStore(page, 'fillfree', 'records', 'r1'))
    .toMatchObject({ address: posting, stage: 'applied', sentBy: 'person' });
  expect(await recordsOn(page)).toHaveLength(1);
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  await expect(board.getByRole('grid', { name: 'Applied 1' })).toContainText('Harbour Pilot');
});

/** Greenhouse's page after a send, its heading and its sentence the employer's own. */
const THANKS = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Thank you for applying</title></head>
  <body>
    <main>
      <h1>Thank you for your interest in Practice Studio!</h1>
      <p>Your application has been received. <span>If we see a match, we’ll be in touch.</span></p>
      <a href="/practice-studio">View more jobs at Practice Studio</a>
    </main>
  </body>
</html>`;

test('a job kept moves to Applied where the page after its send thanks them in the employer’s own words', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', {
    id: 'r1',
    createdAt: 1,
    updatedAt: 1,
    address: GREENHOUSE.address,
    title: 'Harbour Pilot',
    stage: 'saved',
    moves: [],
    documents: [],
    answers: [],
    notes: '',
    steps: [],
    contacts: [],
  });
  const job = await openForm(page, serviceWorker, GREENHOUSE);
  await job.route(
    (url) => url.pathname.endsWith('/confirmation'),
    (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: THANKS }),
  );
  // Its form sent as the board's own is, to the page it thanks them on.
  await job.evaluate((address) => {
    const form = document.getElementById('application-form') as HTMLFormElement;
    form.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.location.assign(`${address}/confirmation`);
      },
      true,
    );
  }, GREENHOUSE.address);

  await sendByHand(job, GREENHOUSE);
  await expect(job.getByRole('heading', { name: /^Thank you for your interest/ })).toBeVisible();

  await expect
    .poll(() => readStore(page, 'fillfree', 'records', 'r1'))
    .toMatchObject({ title: 'Harbour Pilot', stage: 'applied', sentBy: 'person' });
  expect(await recordsOn(page)).toHaveLength(1);
});

test('the side panel beside the tab says it was added at Applied, with the way to it', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  // The panel at a side panel's width, beside the tab opened after it, as in a browser.
  const panel = await page.context().newPage();
  await panel.setViewportSize({ width: 380, height: 800 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await openForm(page, serviceWorker, LEVER);

  await sendByHand(job, LEVER);
  await expect(job.getByRole('heading', { name: 'Application submitted!' })).toBeVisible();

  await expect(
    panel.getByRole('status').filter({ hasText: 'Added to your applications, at Applied.' }),
  ).toBeVisible();
  const [kept] = await recordsOn(page);
  await expect(panel.getByRole('link', { name: 'Open it' })).toHaveAttribute(
    'href',
    `chrome-extension://${extensionId}/dashboard.html#/applications/${String(kept?.['id'])}`,
  );
  await expect(panel.getByText('No form on this page yet.')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Save this job' })).toHaveCount(0);
});

test('a send a script presses, as fillfree’s agent does, isn’t taken for theirs', async ({
  page,
  serviceWorker,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const scripted = await openForm(page, serviceWorker, GREENHOUSE);
  await scripted.evaluate(() => {
    const form = document.getElementById('application-form') as HTMLFormElement;
    form.noValidate = true;
    form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
  });
  await expect(
    scripted.getByRole('heading', { name: 'Your application has been submitted.' }),
  ).toBeVisible();

  // One sent by hand after it is kept; the scripted one before it never is.
  const byHand = await openForm(page, serviceWorker, ASHBY);
  await sendByHand(byHand, ASHBY);
  await expect.poll(async () => (await recordsOn(page)).length).toBe(1);
  expect(await recordsOn(page)).toEqual([expect.objectContaining({ address: ASHBY.address })]);
});
