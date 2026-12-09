import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import { readStore } from './storage';
import {
  answerBoards,
  cardIn,
  GREENHOUSE,
  panelBeside,
  runStatus,
  siteSaw,
  skipCard,
  type StandIn,
} from './sites';

/*
 * SPEC 2.4 in the side panel, against the built extension: "When an employer says not to use AI,
 * fillfree warns plainly and lets the person decide", and "a fixture posting that asks for no AI
 * brings up the warning before any draft". Their AI is a server on their own computer, stood in
 * for, so every request to it is seen and nothing reaches a real one. The board is a stand-in too.
 */

const RULE = 'Please do not use AI tools to write your answers.';
const WHY = 'What draws you to working on the water?';
const BOARD = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs';
/** Their AI: a server on their own computer, which needs no key. */
const LOCAL = 'http://localhost:11434';
const STRONG = { strong: true, structured: true, streaming: true, contextTokens: 128_000 };
/** The why answer their AI writes, once they choose it. */
const WRITTEN = 'The people on the night crossings are why I want to work here.';
/** The why answer from their taps, in code, while their AI is held. */
const TAPPED = 'What draws me here is the people.';

/** A made-up posting that asks for no AI and names its company, as Greenhouse's board gives one. */
const POSTING = [
  '<p>At Practice Studio we keep 12 islands connected all year, in any weather.</p>',
  '<h3>How to apply</h3>',
  `<p>${RULE}</p>`,
]
  .join('')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

/** Practice Studio's next posting on its board, with the same form. */
const NEXT: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4101',
};

test.use({ grantedSites: ['http://localhost/*'] });

/**
 * A person with a resume and their own AI, and Practice Studio's two postings on its board, both
 * asking for no AI. Gives back every request their AI is sent, by its task: the why card's answer
 * written as `WRITTEN`, and no hooks of its own for anything else.
 */
async function setUp(context: BrowserContext, page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  // Away from onboarding before their AI connects: there it would start filling in the resume
  // with it, a request this spec's route would count as the panel's, as it did under load.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await putSetting(page, 'aiConnections', [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: `${LOCAL}/v1`,
      capabilities: STRONG,
    },
  ]);
  await answerBoards(context, {
    [`${BOARD}/4100`]: { content: POSTING },
    [`${BOARD}/4101`]: { content: POSTING },
  });
  const asked: string[] = [];
  await context.route(`${LOCAL}/**`, async (route) => {
    const body = route.request().postDataJSON() as {
      response_format?: { json_schema?: { name?: string } };
    } | null;
    const task = body?.response_format?.json_schema?.name ?? route.request().url();
    asked.push(task);
    const content = task === 'answer' ? { parts: [WRITTEN] } : { hooks: [] };
    await route.fulfill({
      json: {
        model: 'llama-local',
        choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }],
      },
    });
  });
  return asked;
}

/** The side panel beside a posting, its run started. */
async function filling(context: BrowserContext, extensionId: string, site: StandIn) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  return { panel, job };
}

/** Skips the panel's cards up to the why card, and writes its answer from "The people". */
async function writeWhy(panel: Page) {
  const heading = cardIn(panel).getByRole('heading');
  while ((await heading.textContent()) !== WHY) await skipCard(panel);
  const card = cardIn(panel);
  await card.getByRole('button', { name: 'The people' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  return card.getByRole('textbox', { name: 'The answer' });
}

const warningIn = (panel: Page) =>
  panel.getByRole('region', { name: 'Practice Studio asks you not to use AI' });

/** What the person chose where employers ask for no AI, kept by company. */
const choicesKept = async (page: Page) =>
  (
    (await readStore(page, 'fillfree', 'settings', 'noAiChoices')) as
      { value?: unknown } | undefined
  )?.value;

test('a posting that asks for no AI brings up the warning before any draft, and the company’s next posting follows their choice', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await setUp(context, page, extensionId);
  const first = await filling(context, extensionId, GREENHOUSE);

  // The warning, over the first card, before anything their AI would write.
  const warning = warningIn(first.panel);
  await expect(warning.getByRole('blockquote')).toHaveText(`“${RULE}”`);
  await expect(warning).toContainText('Until you choose, fillfree asks your AI nothing here.');
  await expect(warning).toContainText('fillfree remembers this for Practice Studio.');
  await expect(warning.getByRole('button', { name: 'Use my AI anyway' })).toBeVisible();
  await expect(warning.getByRole('button', { name: 'Write my own answers' })).toBeVisible();
  const card = cardIn(first.panel);
  await expect(card).toBeVisible();
  const below = await card.elementHandle();
  expect(
    await warning.evaluate(
      (shown, after) =>
        (shown.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      below,
    ),
  ).toBe(true);

  // Until they choose, the why card's taps are made a sentence in code: their AI writes nothing.
  await expect(await writeWhy(first.panel)).toHaveValue(TAPPED);
  expect(asked).toEqual([]);

  await warning.getByRole('button', { name: 'Write my own answers' }).click();
  await expect(
    first.panel.getByText(
      'Practice Studio asks you not to use AI, so fillfree asks yours nothing here.',
    ),
  ).toBeVisible();
  await expect(warning).toHaveCount(0);
  await expect.poll(() => choicesKept(page)).toEqual({ 'practice studio': 'myself' });
  expect((await siteSaw(first.job)).submissions).toBe(0);
  await first.panel.close();
  await first.job.close();

  // Practice Studio's next posting: their choice followed, nothing asked again, their AI asked
  // nothing.
  const next = await filling(context, extensionId, NEXT);
  await expect(
    next.panel.getByText(
      'Practice Studio asks you not to use AI, so fillfree asks yours nothing here.',
    ),
  ).toBeVisible();
  await expect(warningIn(next.panel)).toHaveCount(0);
  await expect(await writeWhy(next.panel)).toHaveValue(TAPPED);
  expect(asked).toEqual([]);
  expect((await siteSaw(next.job)).submissions).toBe(0);
});

test('their AI, chosen at the warning, writes the draft, and the choice is kept for the company', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await setUp(context, page, extensionId);
  const { panel, job } = await filling(context, extensionId, GREENHOUSE);

  await warningIn(panel).getByRole('button', { name: 'Use my AI anyway' }).click();

  await expect(
    panel.getByText('Practice Studio asks you not to use AI. You chose to use yours here.'),
  ).toBeVisible();
  await expect.poll(() => choicesKept(page)).toEqual({ 'practice studio': 'their-ai' });
  await expect(await writeWhy(panel)).toHaveValue(WRITTEN);
  await expect(
    cardIn(panel).getByText(
      'Your AI wrote this from your taps. Change anything before you use it.',
    ),
  ).toBeVisible();
  expect(asked.filter((task) => task === 'answer')).toHaveLength(1);
  expect((await siteSaw(job)).submissions).toBe(0);
});
