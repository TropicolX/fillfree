import type { Page } from '@playwright/test';
import { splitAtHyphens } from '../src/ui/components/whole.fixture';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { EMPLOYER_FORM, panelBeside, siteSaw } from './sites';
import { PRESSABLE_ICON, pressIcon } from './toolbar';

/*
 * The side panel beside an employer's own form, on a site the person hasn't allowed fillfree on
 * (SPEC 2.7). The panel can't see such a page until the person presses fillfree's toolbar icon on
 * it; then it asks to be allowed there, and once allowed it reads the form. A test can't answer
 * the browser's prompt: the panel's ask is answered yes there, and the icon's press is what lets
 * fillfree's script into the page.
 */

test.use({ browserArgs: PRESSABLE_ICON });

/** The browser's prompt for a site, answered yes in the panel, from the press on. */
const answerYes = (panel: Page) =>
  panel.evaluate(() => {
    const real = chrome.permissions.contains.bind(chrome.permissions);
    let allowed = false;
    chrome.permissions.request = () => {
      allowed = true;
      return Promise.resolve(true);
    };
    chrome.permissions.contains = (asked: chrome.permissions.Permissions) =>
      allowed ? Promise.resolve(true) : real(asked);
  });

test('asks to be allowed on an employer’s site at the icon’s press, and reads its form once allowed', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, EMPLOYER_FORM);
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  await answerYes(panel);

  await pressIcon(context, extensionId, EMPLOYER_FORM.address);

  await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
  await expect(
    panel.getByText(
      'Once you allow careers.practice-studio.example, fillfree can read this form. You can take it back in Settings.',
    ),
  ).toBeVisible();
  // Counted, not read: nothing of fillfree's answers on the page yet.
  await expect(job.getByLabel('First name')).toHaveValue('');

  await panel.getByRole('button', { name: 'Allow this site' }).click();

  const run = panel.getByRole('status').filter({ hasText: /^(Ready to fill|Filled)/ });
  await expect(run).toHaveText('Ready to fill 5 of 7 fields.');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(run).toHaveText('Filled 5 of 7 fields. 2 left for you.');
  await expect(job.getByLabel('First name')).toHaveValue('Alex');
  await expect(job.getByLabel('Email')).toHaveValue('alex.rivera@example.com');
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('the site it asks about breaks at a dot, never inside a name joined by hyphens, at any panel width', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel } = await panelBeside(context, extensionId, EMPLOYER_FORM);
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();

  await pressIcon(context, extensionId, EMPLOYER_FORM.address);

  await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
  await panel.evaluate(() => document.fonts.ready);
  const split: string[] = [];
  for (let width = 320; width <= 600; width += 2) {
    await panel.setViewportSize({ width, height: 900 });
    const words = await panel.evaluate(splitAtHyphens, undefined);
    split.push(...words.map((word) => `${word} at ${String(width)}px`));
  }
  expect(split).toEqual([]);
});

test('closes the open panel at the icon’s press beside a page with no form, as before', async ({
  context,
  page,
  extensionId,
}) => {
  const NEWS = 'https://news.harbourline.example/today';
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.route('https://news.harbourline.example/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><title>Harbour news</title><h1>Ferries run late</h1><p>Fog again.</p><form><label>Get our news <input type="email"></label><button>Sign up</button></form>',
    }),
  );
  await page.goto(NEWS);
  await page.bringToFront();
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();

  const closed = panel.waitForEvent('close');

  await pressIcon(context, extensionId, NEWS);

  // Heard, with no form there to ask about: the panel closes, and asks nothing.
  await closed;
  expect(panel.isClosed()).toBe(true);
});
