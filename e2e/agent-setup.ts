import { readFile } from 'node:fs/promises';
import type { Page, Worker } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { signInOn, startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { giveResume, saveAnswers } from './onboarding-steps';
import { askPage, type StandIn } from './sites';
import { putRecord } from './storage';

/*
 * What every test of fillfree's agent in the side panel starts from: the stand-in for OpenRouter
 * playing the model's turns, and onboarding as a person goes through it.
 */

export const test = base.extend<{ openRouter: MockOpenRouter }>({
  // OpenRouter's sites, granted up front, as every agent test connects it. The fixture's own
  // default, not a `test.use` in this file: a module is evaluated once a worker, so that would
  // reach only the first spec file each worker ran, and another file's tests would wait on a
  // permission prompt nothing answers.
  grantedSites: OPENROUTER_SITES,
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  openRouter: async ({}, use) => {
    const openRouter = await startMockOpenRouter();
    await use(openRouter);
    await openRouter.close();
  },
  browserArgs: async ({ openRouter }, use) => {
    await use(openRouter.browserArgs);
  },
});

/** Onboarding as a person goes through it: a resume, OpenRouter connected, answers saved. */
export async function setUp(page: Page, extensionId: string) {
  await page.addInitScript(() => {
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('unavailable'),
        create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
      },
    });
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();
  const card = page.getByRole('group', { name: 'Free AI with OpenRouter' });
  await signInOn(card);
  await expect(card).toContainText('Connected using its free models');
  await saveAnswers(
    page,
    ['NO'],
    [
      { topic: 'work', country: 'NO', choice: 'yes' },
      { topic: 'elsewhere', choice: 'sponsor' },
      { topic: 'moving', choice: 'yes' },
      { topic: 'start', choice: 'two-weeks', date: null },
      { topic: 'salary', choice: 'per-job', range: null },
      { topic: 'gender', choice: 'woman' },
      { topic: 'ethnicity', choice: 'not-say' },
      { topic: 'disability', choice: 'not-say' },
      { topic: 'veteran', choice: 'no' },
    ],
  );
}

/** The Greenhouse stand-in's open question, which only the model or the person answers. */
export const QUESTION = 'What draws you to working on the water?';

/**
 * An answer to it the person kept from another form, naming no company, so code fills it: a form
 * with it holds all it needs. From one of fillfree's pages, which it's read afresh after.
 */
export const keepAnswer = (page: Page) =>
  putRecord(page, 'fillfree', 'bank', {
    id: 'answer-the-water',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'answers',
    question: QUESTION,
    category: 'general',
    words: 'I grew up on the water, and the work keeps me near it.',
    standing: null,
    label: '',
    facts: [],
    taps: [],
    when: null,
    where: null,
    questionKinds: [],
    people: [],
    exactFigures: false,
    private: false,
    source: 'typed',
    uses: [],
  });

/**
 * The stand-in as a form that doesn't need its open question: what code knows is all it needs. For
 * the side panel's run, which doesn't fill what they kept from other forms.
 */
export const needsNoAnswer = (job: Page) =>
  job.getByLabel(QUESTION).evaluate((box) => {
    box.removeAttribute('aria-required');
    document.querySelector(`label[for="${box.id}"] span`)?.remove();
  });

/**
 * The page's own IDs, as fillfree's script there gives them, for the model's scripted turns: the
 * open question's and the submit's.
 */
export async function idsOn(serviceWorker: Worker, site: StandIn) {
  const read = (await askPage(serviceWorker, site, 'readPage')) as {
    value: { fields: { id: string; label: string }[] };
  };
  const pressable = (await askPage(serviceWorker, site, 'readActions')) as {
    value: { actions: { id: string; submits: boolean }[] };
  };
  const idOf = (question: string) => read.value.fields.find(({ label }) => label === question)?.id;
  return {
    idOf,
    why: idOf(QUESTION),
    submit: pressable.value.actions.find(({ submits }) => submits)?.id,
  };
}

/**
 * Chooses how far fillfree goes in Settings, and its daily limit where it's given, and waits till
 * both are kept: a page that goes on at once can cut the write short, as a queue test's did.
 */
export async function chooseMode(page: Page, extensionId: string, mode: string, limit?: string) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  const section = page.getByRole('region', { name: 'Applying for you' });
  await section.getByText(mode, { exact: true }).click();
  await expect(section.getByRole('radio', { name: mode })).toBeChecked();
  if (limit !== undefined) {
    const box = section.getByRole('textbox', { name: 'Daily limit' });
    await box.fill(limit);
    await box.press('Enter');
  }
  // Kept: it's there in Settings opened again elsewhere, once the write is done. Reloading this
  // page instead could cut the write short.
  const again = await page.context().newPage();
  await again.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  const shown = again.getByRole('region', { name: 'Applying for you' });
  await expect
    .poll(async () => {
      await again.reload();
      const chosen = await shown.getByRole('radio', { name: mode }).isChecked();
      const kept =
        limit === undefined ||
        (await shown.getByRole('textbox', { name: 'Daily limit' }).inputValue()) === limit;
      return chosen && kept;
    })
    .toBe(true);
  await again.close();
}

/** Where the jobs are, as their board's API says: places the saved answers cover. */
export const IN_OSLO = { location: { name: 'Oslo, Norway' } };
export const API = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs';

/** What a backup made in Settings holds, as a person would download it. */
export async function backUp(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download a backup' }).click();
  const download = await downloading;
  return JSON.parse(await readFile(await download.path(), 'utf8')) as {
    tables: { records?: Record<string, unknown>[]; profiles?: Record<string, unknown>[] };
  };
}
