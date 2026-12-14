import { expect } from './fixtures';
import { API, IN_OSLO, setUp } from './agent-setup';
import { lineUp, rowsOf, test } from './queue-steps';
import { answerBoards } from './sites';

/*
 * A queued run whose AI goes on to the employer's own site, which fillfree may not use yet (SPEC
 * 2.7): it pauses there, and its row asks "Allow fillfree on <site>?". The person's no at the
 * browser skips the job, and its row under "Done" says which site. A test can't press the
 * browser's own prompt, so the page answers it no. The real extension and its background
 * throughout.
 */

const SITE = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';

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
