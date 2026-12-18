import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { cardIn, GREENHOUSE, panelBeside, siteSaw, skipTo } from './sites';

/*
 * What drew them to a job (SPEC 4.14's why chips; DESIGN 6), from saving it to its question, in
 * the side panel beside the Greenhouse stand-in. It's asked as the job is saved, and again at the
 * form's why question where they skipped it; "The pay" is kept for them and never written. Their
 * AI is an Anthropic key's stand-in: nothing reaches a real AI or the real site.
 */

const WHY = 'What draws you to working on the water?';
const DREW = 'What drew you to it?';

/** What their AI's stand-in writes for the why question. */
const WRITTEN = 'The mission draws me here: keeping the islands connected in any weather.';

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/** Their Anthropic key's stand-in: each request to write an answer gets `WRITTEN`, and is kept. */
async function serveAnthropic(panel: Page) {
  const writings: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const writes = JSON.stringify(sent.output_config ?? {}).includes('"parts"');
    if (writes) writings.push(textOf(sent));
    const answer = writes ? { fits: true, parts: [WRITTEN] } : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return writings;
}

/** The side panel beside the stand-in's posting, its job just saved. */
async function saved(context: Parameters<typeof panelBeside>[0], page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const writings = await serveAnthropic(panel);
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  return { panel, job, writings };
}

/** The run's status: the panel says the job is in their applications too, once it's saved. */
const run = (panel: Page) =>
  panel.getByRole('status').filter({ hasText: /^(Ready to fill|Filled)/ });

/**
 * The panel's chips for what drew them: under the job saved, asked as "What drew you to it?", or
 * on the why question's card, named by the form's question, which asks it already.
 */
const chip = (panel: Page, name: string, asked = DREW) =>
  panel.getByRole('toolbar', { name: asked }).getByRole('button', { name, exact: true });

test.use({ grantedSites: [API_SITES.anthropic] });

test('asks what drew them as the job is saved; skipped there, the why question asks it, and the pay is in no request and no answer', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel, job, writings } = await saved(context, page, extensionId);

  // Asked under the job saved, and skipped.
  await expect(panel.getByRole('toolbar', { name: DREW })).toHaveAccessibleDescription(
    'For when the job’s form asks why you want it. The pay stays out of your answer.',
  );
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect(panel.getByRole('toolbar', { name: DREW })).toHaveCount(0);

  // Asked again at the form's why question, nothing tapped.
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(run(panel)).toHaveText(/^Filled/);
  await skipTo(panel, WHY);
  await expect(cardIn(panel).getByRole('toolbar', { name: WHY })).toHaveAccessibleDescription(
    'The pay stays out of your answer.',
  );
  await expect(cardIn(panel).getByText(DREW)).toHaveCount(0);
  for (const name of ['The mission', 'The pay']) {
    await expect(chip(panel, name, WHY)).toHaveAttribute('aria-pressed', 'false');
    await chip(panel, name, WHY).click();
  }
  await cardIn(panel).getByRole('button', { name: 'Write it' }).click();
  await expect(cardIn(panel).getByRole('textbox', { name: 'The answer' })).toHaveValue(WRITTEN);

  // One request wrote it, from the mission and nothing of the pay.
  expect(writings).toHaveLength(1);
  expect(writings[0]).toMatch(/mission/i);
  expect(writings[0]).not.toMatch(/\bpay\b/i);
  await cardIn(panel).getByRole('button', { name: 'Use this' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue(WRITTEN);
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('what they tapped as the job was saved, the pay with it, opens the why question, and the pay stays out', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel, job, writings } = await saved(context, page, extensionId);
  await chip(panel, 'The mission').click();
  await chip(panel, 'The pay').click();
  await panel
    .getByRole('textbox', { name: 'In your own words (optional)' })
    .fill('I crossed on their night boat every summer.');
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect(panel.getByRole('toolbar', { name: DREW })).toHaveCount(0);

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(run(panel)).toHaveText(/^Filled/);
  await skipTo(panel, WHY);
  await expect(cardIn(panel).getByRole('toolbar', { name: WHY })).toHaveAccessibleDescription(
    'Tapped as you saved the job. The pay stays out of your answer.',
  );
  await expect(chip(panel, 'The mission', WHY)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(panel, 'The pay', WHY)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(panel, 'The product', WHY)).toHaveAttribute('aria-pressed', 'false');
  await expect(
    cardIn(panel).getByRole('textbox', { name: 'In your own words (optional)' }),
  ).toHaveValue('I crossed on their night boat every summer.');
  await cardIn(panel).getByRole('button', { name: 'Write it' }).click();
  await expect(cardIn(panel).getByRole('textbox', { name: 'The answer' })).toHaveValue(WRITTEN);

  expect(writings).toHaveLength(1);
  expect(writings[0]).toContain('I crossed on their night boat every summer.');
  expect(writings[0]).not.toMatch(/\bpay\b/i);
  await cardIn(panel).getByRole('button', { name: 'Use this' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue(WRITTEN);
});
