import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { clockTime } from '../src/app/clock';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { FREE_CONNECTION_ID } from '../src/ai/openrouter/free-connection';
import { expect } from './fixtures';
import { idsOn, IN_OSLO, QUESTION, setUp, test } from './agent-setup';
import { putSetting, storedSetting } from './onboarding-steps';
import { answerBoards, GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';
import { putRecord } from './storage';

/*
 * Several free AIs (SPEC 2.3): with OpenRouter's free models, a Gemini key and a paid
 * OpenAI key connected, and OpenRouter's allowance used up for the day as the agent works, the
 * run goes on with the Gemini key, the panel names it, and the paid key is asked nothing. The
 * next run goes straight to the Gemini key. The real extension and driver throughout, with
 * stand-ins for each AI.
 */

test.use({ grantedSites: [...OPENROUTER_SITES, API_SITES.gemini, API_SITES.openai] });

/** Made up, and in no real key's shape. */
const KEY = 'stand-in-key-not-a-real-one';
const STRONG = { strong: true, structured: true, streaming: true, contextTokens: 128_000 };

/** The Gemini key and the OpenAI key, connected beside the free OpenRouter one, with their keys. */
async function connectMore(page: Page) {
  const made = (await storedSetting(page, 'aiConnections')) as object[];
  await putSetting(page, 'aiConnections', [
    ...made,
    { id: 'gemini', kind: 'gemini', model: 'gemini-stand-in', capabilities: STRONG },
    { id: 'openai', kind: 'openai', model: 'gpt-sol', capabilities: STRONG },
  ]);
  for (const id of ['gemini', 'openai']) {
    await putRecord(page, 'fillfree-secrets', 'secrets', {
      name: `provider:${id}:api-key`,
      value: KEY,
    });
  }
}

/**
 * Gemini's stand-in on the panel: each of the agent's turns gets the next of its `steps`, in
 * Gemini's own shape, then a stop. It counts the turns it was asked.
 */
async function geminiPlays(panel: Page): Promise<{ asked: number; steps: object[] }> {
  const seen = { asked: 0, steps: [] as object[] };
  await panel.route('https://generativelanguage.googleapis.com/**', async (route: Route) => {
    seen.asked += 1;
    const step = seen.steps.shift() ?? { action: 'stop', reason: 'Nothing more to do.' };
    await route.fulfill({
      json: {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: JSON.stringify({ step }) }] },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 8 },
      },
    });
  });
  return seen;
}

/** The log's line for a move to the Gemini key. */
const moved = (panel: Page) =>
  panel.getByRole('listitem').filter({ hasText: /^Using your Gemini key/ });

test('a free AI used up for the day gives way to the next free one mid-run, the panel names it, and the paid key is asked nothing', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await connectMore(page);
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': IN_OSLO,
  });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  // OpenRouter answers the agent's first turn: today's free requests are used up, back in hours.
  const back = Date.now() + 10 * 3_600_000;
  openRouter.agentUsedUpUntil = back;
  const gemini = await geminiPlays(panel);
  gemini.steps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );
  const paid: string[] = [];
  await panel.route('https://api.openai.com/**', async (route) => {
    paid.push(route.request().url());
    await route.fulfill({ status: 500, body: 'The paid key was asked.' });
  });

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  // The log's line for the move, with when OpenRouter comes back on the person's clock, as the
  // browser has it, on its own line under it: the log folded once it's over, and opened.
  await panel.getByRole('button', { name: /^Show all/ }).click();
  const locale = await panel.evaluate(() => new Intl.DateTimeFormat().resolvedOptions().locale);
  await expect(moved(panel)).toContainText(
    `Using your Gemini key The free AI with OpenRouter is used up until ${clockTime(back, locale)}`,
  );
  expect((await siteSaw(job)).submissions).toBe(0);
  // One refused turn on OpenRouter, the two after it on Gemini, and none on the paid key.
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  expect(gemini.asked).toBe(2);
  expect(paid).toEqual([]);
  // Kept for every page until it comes back.
  expect(await storedSetting(page, 'aiSpent')).toEqual({ [FREE_CONNECTION_ID]: back });

  // The next run starts on the Gemini key, says so, and asks OpenRouter nothing more.
  await panel.getByRole('button', { name: 'Back to the form' }).click();
  gemini.steps.push({ action: 'click', id: submit });
  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(moved(panel)).toHaveCount(1);
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  expect(gemini.asked).toBe(3);
  expect(paid).toEqual([]);
});

test('a free model that’s gone gives way to the next on the account’s list, which the connection then keeps', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const [free] = (await storedSetting(page, 'aiConnections')) as { model: string }[];
  // OpenRouter takes the model fillfree connected with away, and the account lists others.
  const taken = free?.model ?? '';
  openRouter.gone.add(taken);
  openRouter.models = [
    { id: 'finch/three-32b:free', structured: true },
    { id: 'wren/two-8b:free' },
  ];
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': IN_OSLO,
  });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );
  const before = openRouter.seen.chats.length;

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  // The gone one asked once; the first free one on the list that answers in a fixed shape after.
  expect(openRouter.seen.chats.slice(before)).toEqual([
    taken,
    'finch/three-32b:free',
    'finch/three-32b:free',
  ]);
  const [kept] = (await storedSetting(page, 'aiConnections')) as { id: string; model: string }[];
  expect(kept).toMatchObject({ id: FREE_CONNECTION_ID, model: 'finch/three-32b:free' });
});
