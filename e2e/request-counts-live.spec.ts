import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { expect, test } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import { beside, card, TAKE, URGENT } from './panel-page';
import {
  answerBoards,
  applicationsWorkedOn,
  cardIn,
  GREENHOUSE,
  GREENHOUSE_LEAD,
  GREENHOUSE_STORY,
  panelBeside,
  runStatus,
  skipCard,
  type StandIn,
} from './sites';

/*
 * The request counts with a real AI, live (SPEC 4.14's request budget), opt-in: LIVE_CHECKS=1 runs
 * it, with an Anthropic key read from LIVE_ENV_FILE (or .env at the repo root). The key is never
 * printed, and traces are off. Each request the side panel sends goes through to Anthropic, counted
 * by the shape of answer it asks for. A made-up person and made-up postings only.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
const CHARGE = 'Tell us about a time you took charge of a crew.';
const WHY = 'What draws you to working on the water?';
const TOLD = 'The crew was short on the night run and the skipper was stuck';
const PART = 'I ran the handover';
const GREENHOUSE_JOB = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100';
const POSTING = [
  '<p>We keep 12 islands connected all year, in any weather.</p>',
  '<h3>About the role</h3>',
  '<p>You will crew the night crossings, home every morning.</p>',
]
  .join('')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

/** The Anthropic key, or nothing where there's none to read. */
function liveKey(): string | undefined {
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

test.skip(process.env['LIVE_CHECKS'] !== '1', 'a live check: LIVE_CHECKS=1 runs it');
test.skip(liveKey() === undefined, 'no Anthropic key to run it with');
// Traces record what pages send and show; a live check keeps none.
test.use({ grantedSites: [API_SITES.anthropic], trace: 'off' });

/** Connects their real key, with the smallest Claude model it lists. */
async function connect(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/anthropic`);
  await page.getByLabel('Key', { exact: true }).fill(liveKey() ?? '');
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: /Haiku/ }).first().click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible({
    timeout: 30_000,
  });
  // Past the first three cards that show two versions to pick from: each draft is one request.
  await putSetting(page, 'twoVersionsShown', 3);
}

/** Each request the panel sends to Anthropic, by the shape of answer it asks for, let through. */
async function count(panel: Page) {
  const asked: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown } | null;
    const shape = JSON.stringify(sent?.output_config ?? {});
    // Named by what it asks for: "facts" heard in a story, "parts" of an answer, "sentences"
    // rewritten where a draft tripped a tell-tale, an opinion's "views", what a person "does",
    // a posting's "hooks"; any other by its answer's first property.
    const named = ['facts', 'parts', 'views', 'does', 'hooks', 'sentences'].find((key) =>
      shape.includes(`"${key}"`),
    );
    asked.push(named ?? /"properties":\{"(\w+)"/.exec(shape)?.[1] ?? 'text');
    await route.continue();
  });
  return asked;
}

/**
 * What was asked, said in the run's output to be recorded, held to the budget: each of `exactly`
 * as many times as it says, a tell-tale rewrite at most once a draft, and nothing else.
 */
function heldTo(what: string, asked: readonly string[], exactly: Record<string, number>) {
  const counted: Record<string, number> = {};
  for (const kind of asked) counted[kind] = (counted[kind] ?? 0) + 1;
  const requests = `${String(asked.length)} request${asked.length === 1 ? '' : 's'}`;
  console.log(`${what}: ${requests} ${JSON.stringify(counted)}`);
  const { sentences = 0, ...rest } = counted;
  expect(rest).toEqual(exactly);
  expect(sentences).toBeLessThanOrEqual(exactly['parts'] ?? 0);
}

/** The side panel beside a Greenhouse stand-in, filled, at the card for `question`. */
async function atTheCard(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
  question: string,
) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  const asked = await count(panel);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/, { timeout: 60_000 });
  const heading = cardIn(panel).getByRole('heading');
  // Each skip waits for the next card, so the one asked for is never skipped while it loads.
  for (let now = await heading.textContent(); now !== question; now = await heading.textContent()) {
    await skipCard(panel);
    await expect(heading).not.toHaveText(now ?? '');
  }
  await expect(heading).toHaveText(question);
  return { panel, job, asked, card: cardIn(panel) };
}

/** Tells the story card the story, typed, from its spark to the facts their AI heard. */
async function tell(story: Locator) {
  await story.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
  await story.getByRole('button', { name: 'Parcel' }).click();
  await story.getByLabel('Tell me what happened, like you’d tell a friend.').fill(TOLD);
  await story.getByRole('button', { name: 'Next' }).click();
  await story.getByRole('textbox', { name: 'What was your part?' }).fill(PART);
  await story.getByRole('button', { name: 'Next' }).click();
  await story.getByRole('button', { name: 'Shipped on time' }).click();
  await expect(story.getByText('Step 5 of 5: the facts')).toBeVisible({ timeout: 60_000 });
}

test('a new story takes two requests, three where its draft trips a tell-tale, and a reused one takes one, with a real AI', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await connect(page, extensionId);

  const first = await atTheCard(context, extensionId, GREENHOUSE_STORY, LED);
  await tell(first.card);
  await first.card.getByRole('button', { name: 'These are right' }).click();
  await expect(first.card.getByRole('textbox', { name: LED })).not.toHaveValue('', {
    timeout: 60_000,
  });
  heldTo('A new story', first.asked, { facts: 1, parts: 1 });
  await first.panel.close();
  await first.job.close();

  const second = await atTheCard(context, extensionId, GREENHOUSE_LEAD, CHARGE);
  await expect(second.card.getByRole('textbox', { name: CHARGE })).not.toHaveValue('', {
    timeout: 60_000,
  });
  heldTo('A reused story', second.asked, { parts: 1 });

  // Each in the usage log under its own application, the one worked on last first.
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([
    new RegExp(`${String(second.asked.length)} requests?$`),
    new RegExp(`${String(first.asked.length)} requests?$`),
  ]);
});

test('the why card, the how-you-work card and the opinion card each take what their budget says, with a real AI', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await connect(page, extensionId);

  // The why card: the posting's hooks read once, and its draft written once from a tap.
  await answerBoards(context, { [GREENHOUSE_JOB]: { content: POSTING } });
  const why = await atTheCard(context, extensionId, GREENHOUSE, WHY);
  await expect(why.card.getByRole('checkbox').first()).toBeVisible({ timeout: 60_000 });
  await why.card.getByRole('button', { name: 'The people' }).click();
  await why.card.getByRole('button', { name: 'Write it' }).click();
  await expect(why.card.getByRole('textbox', { name: 'The answer' })).not.toHaveValue('', {
    timeout: 60_000,
  });
  heldTo('The why card', why.asked, { hooks: 1, parts: 1 });
  await why.panel.close();
  await why.job.close();

  // A way of working: what they might do, asked once.
  let how: string[] = [];
  const { panel: howPanel, job: howJob } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/how',
    before: async (opened) => {
      how = await count(opened);
    },
  });
  await howPanel.getByRole('button', { name: 'Fill it' }).click();
  await expect(card(howPanel).getByRole('heading')).toHaveText(URGENT);
  await expect(card(howPanel).getByText('What do you do?')).toBeVisible({ timeout: 60_000 });
  heldTo('The how-you-work card', how, { does: 1 });
  await howPanel.close();
  await howJob.close();

  // An opinion: its views, asked once.
  let opinion: string[] = [];
  const { panel: opinionPanel } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/opinion',
    before: async (opened) => {
      opinion = await count(opened);
    },
  });
  await opinionPanel.getByRole('button', { name: 'Fill it' }).click();
  await expect(card(opinionPanel).getByRole('heading')).toHaveText(TAKE);
  await expect(card(opinionPanel).getByText('Which is closest?')).toBeVisible({ timeout: 60_000 });
  heldTo('The opinion card', opinion, { views: 1 });
});
