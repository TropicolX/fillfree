import type { BrowserContext, Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { expect } from './fixtures';
import { API, IN_OSLO, setUp } from './agent-setup';
import { lineUp, rowsOf, test } from './queue-steps';
import { answerBoards, EMPLOYER_FORM, GREENHOUSE, siteSaw } from './sites';
import { joinedArgs, serveStandIns } from './stand-in-server';

/*
 * A queued run whose AI goes on to the employer's own site, which fillfree may not use yet (SPEC
 * 2.7): it pauses there, and its row asks "Allow fillfree on <site>?". The person's no at the
 * browser skips the job, and its row under "Done" says which site; their yes carries the run on,
 * and it fills the employer's own form there. A test can't press the browser's own prompt, so the
 * page answers it. The real extension and its background throughout.
 */

const SITE = EMPLOYER_FORM.address;

test('skips a queued job at a site the person doesn’t allow, and says which under Done', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await answerBoards(context, { [`${API}/4101`]: IN_OSLO });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  // The person says no when the browser asks.
  await page.addInitScript(() => {
    chrome.permissions.request = () => Promise.resolve(false);
  });
  openRouter.agentSteps.push({ action: 'go_to', url: SITE });

  await lineUp(page, [1]);

  const needs = page.getByRole('region', { name: /^Needs you/ });
  await expect(needs.getByText('Allow fillfree on careers.practice-studio.example?')).toBeVisible({
    timeout: 60_000,
  });
  await needs.getByRole('button', { name: 'Allow it: Harbour Pilot 1' }).click();

  const done = page.getByRole('region', { name: /^Done/ });
  await expect(
    done.getByText('Skipped. You didn’t allow fillfree on careers.practice-studio.example.'),
  ).toBeVisible();
  expect(await rowsOf(page)).toEqual([
    expect.objectContaining({ title: 'Harbour Pilot 1', state: 'ended', why: 'not-allowed' }),
  ]);
});

/** The queue's tab once it shows the employer's form. */
async function tabAt(context: BrowserContext, address: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(
      () => {
        found = context.pages().find((each) => each.url() === address);
        return found !== undefined;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  if (found === undefined) throw new Error(`No tab at ${address}.`);
  return found;
}

test.describe('where the person allows the site', () => {
  // The build has the site, as the person's "Allow" gives it: the browser's check for it says no
  // until the press, below, so the run pauses there first. Its form is served under its own host.
  test.use({
    grantedSites: [...OPENROUTER_SITES, `${EMPLOYER_FORM.origin}/*`],
    // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other.
    // eslint-disable-next-line no-empty-pattern
    sites: async ({}, use) => {
      const sites = await serveStandIns([GREENHOUSE, EMPLOYER_FORM]);
      await use(sites);
      await sites.close();
    },
    browserArgs: async ({ openRouter, sites }, use) => {
      await use(joinedArgs(openRouter.browserArgs, sites.browserArgs));
    },
  });

  test('carries a queued job on at the site, and fills the employer’s own form there', async ({
    page,
    context,
    extensionId,
    openRouter,
    serviceWorker,
  }) => {
    await setUp(page, extensionId);
    await answerBoards(context, { [`${API}/4101`]: IN_OSLO });
    await serviceWorker.evaluate((site) => {
      const real = chrome.permissions.contains.bind(chrome.permissions);
      Object.assign(globalThis, { siteAllowed: false });
      chrome.permissions.contains = (asked: chrome.permissions.Permissions) =>
        (asked.origins ?? []).includes(site) &&
        !(globalThis as unknown as { siteAllowed: boolean }).siteAllowed
          ? Promise.resolve(false)
          : real(asked);
    }, `${EMPLOYER_FORM.origin}/*`);
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    // The person says yes when the browser asks.
    await page.addInitScript(() => {
      chrome.permissions.request = () => Promise.resolve(true);
    });
    // Once to the site, where the run pauses; once more as it's carried on.
    openRouter.agentSteps.push({ action: 'go_to', url: SITE }, { action: 'go_to', url: SITE });

    await lineUp(page, [1]);

    const needs = page.getByRole('region', { name: /^Needs you/ });
    await expect(needs.getByText('Allow fillfree on careers.practice-studio.example?')).toBeVisible(
      { timeout: 60_000 },
    );
    await serviceWorker.evaluate(() => {
      Object.assign(globalThis, { siteAllowed: true });
    });
    await needs.getByRole('button', { name: 'Allow it: Harbour Pilot 1' }).click();

    const form = await tabAt(context, SITE);
    await expect(form.getByLabel('First name')).toHaveValue('Alex', { timeout: 30_000 });
    await expect(form.getByLabel('Last name')).toHaveValue('Rivera');
    await expect(form.getByLabel('Email')).toHaveValue('alex.rivera@example.com');
    expect((await siteSaw(form)).submissions).toBe(0);
  });
});
