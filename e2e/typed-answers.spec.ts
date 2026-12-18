import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { beside, BOARD, SPONSORSHIP, WHY, withResume } from './panel-page';
import { readStore } from './storage';
import { runStatus } from './sites';

/*
 * The answers a person types on a form's own page to the questions fillfree left them, offered in
 * the side panel once they send it themselves, and kept at their press (SPEC 4.2). The real
 * extension: the panel's reading of the form, the page script hearing the send, the background
 * keeping the application, and the bank.
 */

const TYPED = 'I grew up crewing the island ferries.';

/** The page Greenhouse moves to once an application went, in its words. */
const CONFIRMATION = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Thank you for applying</title></head>
  <body><h1>Thank you for applying!</h1></body>
</html>`;

/** Every entry in the answer bank, read from one of fillfree's pages. */
async function bankOn(page: Page): Promise<Record<string, unknown>[]> {
  const keys = ((await readStore(page, 'fillfree', 'bank')) ?? []) as string[];
  return Promise.all(
    keys.map(async (key) => (await readStore(page, 'fillfree', 'bank', key)) as never),
  );
}

test('the side panel offers the answers typed on the page once it’s sent by hand, and keeps those ticked', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');

  // The two left to them, typed on the page instead of on the panel's cards, then sent.
  await job.getByLabel(SPONSORSHIP).selectOption({ label: 'No' });
  await job.getByLabel(WHY).fill(TYPED);
  // Its form's send adds what it held to the address; the page is known by its path.
  await job.route(
    (url) => url.pathname.endsWith('/confirmation'),
    (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: CONFIRMATION }),
  );
  await job.evaluate((to) => {
    const form = document.querySelector('form');
    if (form !== null) form.action = to;
  }, `${BOARD}/practice-studio/jobs/4100/confirmation`);
  await job.getByRole('button', { name: 'Submit application' }).click();
  await expect(job.getByRole('heading', { name: 'Thank you for applying!' })).toBeVisible();

  await expect(
    panel.getByRole('status').filter({ hasText: 'Added to your applications, at Applied.' }),
  ).toBeVisible();
  const offer = panel.getByRole('region', { name: 'Keep your answers for next time?' });
  await expect(offer.getByRole('checkbox')).toHaveCount(2);
  await expect(offer.getByRole('checkbox', { name: SPONSORSHIP })).toBeChecked();
  await expect(offer.getByRole('checkbox', { name: WHY })).toBeChecked();
  await expect(offer.getByText(TYPED)).toBeVisible();
  // Nothing typed on the page is kept before they press.
  expect((await bankOn(page)).filter(({ shelf }) => shelf === 'answers')).toEqual([]);

  await offer.getByText(WHY).click();
  await offer.getByRole('button', { name: 'Keep them' }).click();

  await expect(panel.getByRole('heading', { name: 'Kept for next time' })).toBeFocused();
  await expect
    .poll(async () => (await bankOn(page)).filter(({ shelf }) => shelf === 'answers'))
    .toEqual([expect.objectContaining({ question: SPONSORSHIP, words: 'No' })]);
});
