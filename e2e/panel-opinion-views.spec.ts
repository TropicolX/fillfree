import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { beside, card, TAKE, withResume } from './panel-page';
import { applicationsWorkedOn, runStatus } from './sites';

/*
 * The opinion card's views from their AI, end to end (SPEC 4.14), with its request in the usage
 * log under the application (SPEC 4.14's request budget). Their AI is an Anthropic key's
 * stand-in. Nothing reaches a real AI.
 */

const VIEWS = ['Fair, with a say in the rota', 'Hard on families'];

/** Their AI's stand-in, suggesting `VIEWS`. Gives back what each request asked for, in turn. */
async function serveAnthropic(panel: Page) {
  const asked: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    asked.push(shape.includes('"views"') ? 'views' : shape);
    await route.fulfill({
      json: message([{ type: 'text', text: JSON.stringify({ views: VIEWS }) }]),
    });
  });
  return asked;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('offers the views their AI suggests on the opinion card, its request logged against the application', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await connectAnthropic(page, extensionId);
  let asked: string[] = [];
  const { panel } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/opinion',
    before: async (opened) => {
      asked = await serveAnthropic(opened);
    },
  });

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await expect(card(panel).getByRole('heading')).toHaveText(TAKE);
  for (const view of VIEWS) await expect(card(panel).getByText(view)).toBeVisible();
  expect(asked).toEqual(['views']);

  // Its one request in the usage log under the application.
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([/1 request$/]);
});
