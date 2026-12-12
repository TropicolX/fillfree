import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { GREENHOUSE, panelBeside } from './sites';

/*
 * Saving a job whose page gives no place or pay, from the side panel: their AI reads both from
 * its text, in one request. Their AI is an Anthropic key's stand-in, and the page Greenhouse's,
 * served under its real hostname. Nothing reaches a real AI or board.
 */

const PLACE_AND_PAY = 'Based in Rotterdam. Salary: €60.000 – €70.000 per year.';

/** Their AI's stand-in, reading the place and pay from `PLACE_AND_PAY`. What each request asked. */
async function serveAnthropic(panel: Page) {
  const asked: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    asked.push(shape.includes('"places"') ? 'place and pay' : shape);
    const read = {
      places: [{ place: 'Rotterdam', passage: 'Based in Rotterdam' }],
      pays: [
        {
          currency: 'EUR',
          lowest: 60_000,
          highest: 70_000,
          per: 'year',
          passage: 'Salary: €60.000 – €70.000 per year',
        },
      ],
    };
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(read) }]) });
  });
  return asked;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('their AI reads the place and pay a saved job’s page doesn’t give, in one request', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const asked = await serveAnthropic(panel);
  await job.evaluate((words) => {
    const line = Object.assign(document.createElement('p'), { textContent: words });
    document.querySelector('h1 + p')?.after(line);
  }, PLACE_AND_PAY);

  await panel.getByRole('button', { name: 'Save this job' }).click();

  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  const saved = panel.getByRole('region', { name: 'Harbour Pilot' });
  await expect(saved.getByText('Rotterdam', { exact: true })).toBeVisible();
  await expect(saved.getByText('€60,000 to €70,000 a year')).toBeVisible();
  // The stand-in's page names no company of its own, and their AI isn't asked for one.
  await expect(saved.getByText(/couldn’t find/)).toHaveText(
    'fillfree couldn’t find its company on the page.',
  );
  expect(asked).toEqual(['place and pay']);
});
