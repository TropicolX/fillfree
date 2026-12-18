import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { cardIn as card, GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';
import { clearStore, readStore } from './storage';

/*
 * A file the form asks for, chosen on its card in the side panel and put into the form's own
 * file input (SPEC 4.7), on the Greenhouse stand-in. Nothing is ever submitted.
 */

const RESUME = 'src/resume/fixtures/alex-rivera.pdf';

/** The names of the files a file input on the page holds. */
const held = (job: Page, id: string) =>
  job
    .locator(`#${id}`)
    .evaluate((input: HTMLInputElement) => [...(input.files ?? [])].map(({ name }) => name));

/** Skips cards until the one asking `question` is up. */
async function skipTo(panel: Page, question: string | RegExp): Promise<void> {
  const heading = card(panel).getByRole('heading');
  for (let skips = 0; skips < 20; skips++) {
    await expect(heading).toBeVisible();
    if ((await heading.innerText()).search(question) !== -1) return;
    const was = await heading.innerText();
    await card(panel).getByRole('button', { name: 'Skip' }).click();
    await expect(heading).not.toHaveText(was);
  }
  throw new Error(`No card asked “${String(question)}”.`);
}

test('a cover letter is chosen on its card and goes into the form’s own input, and nothing is kept of it', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
  const kept = await readStore(page, 'fillfree', 'files');

  await skipTo(panel, 'Cover Letter');
  // Only a file to choose, of the kinds the form's own input takes: nothing to say of keeping.
  await expect(card(panel).getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await expect(card(panel)).not.toContainText('keeps');
  const chooser = card(panel).locator('input[type="file"]');
  expect(await chooser.getAttribute('accept')).toContain('.pdf');
  await chooser.setInputFiles(RESUME);

  await expect.poll(() => held(job, 'cover_letter')).toEqual(['alex-rivera.pdf']);
  await expect(runStatus(panel)).toHaveText('Filled 8 of 16 fields. 8 left for you.');
  await panel.getByRole('button', { name: /^Show all/ }).click();
  await expect(panel.getByRole('list', { name: 'What fillfree did' })).toContainText(
    'Attached your cover letter',
  );
  expect(await readStore(page, 'fillfree', 'files')).toEqual(kept);
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('with no file of the resume kept, its card says so, takes one, puts it in the form and keeps it', async ({
  context,
  page,
  extensionId,
}) => {
  // A profile read before fillfree kept the resume's own file: the profile is there, no file is.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await clearStore(page, 'fillfree', 'files');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText('Ready to fill 6 of 16 fields.');

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 6 of 16 fields. 10 left for you.');
  expect(await held(job, 'resume')).toEqual([]);

  // The resume's card says why it's asked, and what choosing it does.
  await skipTo(panel, /^Resume/);
  await expect(card(panel)).toContainText(
    'fillfree has no file of your resume yet. Choose it here, and fillfree keeps it for the next form too.',
  );
  await card(panel).locator('input[type="file"]').setInputFiles(RESUME);

  await expect.poll(() => held(job, 'resume')).toEqual(['alex-rivera.pdf']);
  await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
  await panel.getByRole('button', { name: /^Show all/ }).click();
  await expect(panel.getByRole('list', { name: 'What fillfree did' })).toContainText(
    'Attached your resume',
  );
  // Kept: one file for the profile, so the next form's run attaches it by itself.
  await expect
    .poll(async () => (await readStore(page, 'fillfree', 'files')) as unknown[])
    .toHaveLength(1);
  // And the cover letter's card has nothing to say of keeping.
  await expect(card(panel).getByRole('heading')).toHaveText(/^Cover Letter/);
  await expect(card(panel)).not.toContainText('keeps');
  expect((await siteSaw(job)).submissions).toBe(0);
});
