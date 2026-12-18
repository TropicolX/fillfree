import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { beside, card, NEVER_GUESSED, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * SPEC 2.4's tone for the delicate questions fillfree never guesses, end to end: on a form asking
 * each of them, their own answer said again brief and positive by their AI, from their words
 * alone, and nothing in the form until they fill it in. Their AI is an Anthropic key's stand-in,
 * so nothing reaches a real one.
 */

const GAP = 'Please explain any gaps in your employment history.';
const LEAVING = 'What is your reason for leaving your current role?';
const WEAKNESS = 'What would you say is your greatest weakness?';
const THEIRS =
  'I took eight months off in 2024 to look after my dad, Femi Bello, after his operation. He is well again and I am ready to get back to work now.';
const BRIEF =
  'In 2024 I took eight months off to care for my dad after his operation. He’s well again, and I’m ready to get back to work.';
const MINE =
  'I take on too much at once and then rush the end, so now I plan my week before I say yes to more.';
// What their AI gives back for the weakness: it names a place they never did.
const ADDED = 'I take on too much and rush, so I plan my week in Bristol before I say yes.';

const ORDER = NEVER_GUESSED.map(([question]) => question);

/** Passes over the cards from `from`'s to `to`'s, in the form's order. */
async function skipTo(panel: Page, to: string, from = ORDER[0] ?? '') {
  const heading = card(panel).getByRole('heading');
  for (const question of ORDER.slice(ORDER.indexOf(from), ORDER.indexOf(to))) {
    await expect(heading).toHaveText(question);
    await card(panel).getByRole('button', { name: 'Skip' }).click();
  }
  await expect(heading).toHaveText(to);
}

/** Their AI's stand-in, giving back each of `said` in turn, and every request it was sent. */
async function serveAnthropic(panel: Page, said: string[]) {
  const sent: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    sent.push(route.request().postData() ?? '');
    const parts = [said.shift() ?? ''];
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify({ parts }) }]) });
  });
  return sent;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('says a delicate answer again brief and positive from their words alone, and puts it in only when they fill it in', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await connectAnthropic(page, extensionId);
  let sent: string[] = [];
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/never',
    before: async (opened) => {
      sent = await serveAnthropic(opened, [BRIEF, ADDED]);
    },
  });
  await expect(runStatus(panel)).toHaveText(
    `Nothing here fillfree can fill. ${String(NEVER_GUESSED.length)} left for you.`,
  );
  await skipTo(panel, GAP);

  // Their words, said again: in the box for them to check, and not yet in the form.
  const gap = card(panel).getByRole('textbox', { name: GAP });
  await gap.fill(THEIRS);
  await card(panel).getByRole('button', { name: 'Make it brief and positive' }).click();
  await expect(gap).toHaveValue(BRIEF);
  await expect(card(panel).getByRole('status').filter({ hasText: /\S/ })).toHaveText(
    'Your AI made it brief and positive from what you wrote. Check it says only what’s true.',
  );
  await expect(job.getByLabel(GAP)).toHaveValue('');

  // Its one request held the question and their words, someone in them by who they are, and
  // nothing else of theirs: not their resume's name, place, job or skills, nor the form's other
  // questions.
  expect(sent).toHaveLength(1);
  const [request = ''] = sent;
  expect(request).toContain(GAP);
  expect(request).toContain('I took eight months off in 2024 to look after my dad');
  for (const unsent of ['Femi', 'Bello', 'Alex', 'Portland', 'Parcel', 'Figma', WEAKNESS]) {
    expect(request).not.toContain(unsent);
  }

  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(GAP)).toHaveValue(BRIEF);

  // What names a place they never did isn't taken: their words stay, as they wrote them.
  await skipTo(panel, WEAKNESS, LEAVING);
  const weakness = card(panel).getByRole('textbox', { name: WEAKNESS });
  await weakness.fill(MINE);
  await card(panel).getByRole('button', { name: 'Make it brief and positive' }).click();
  await expect(card(panel).getByRole('status').filter({ hasText: /\S/ })).toHaveText(
    'Your AI’s version said more than you did, so your words are as you wrote them.',
  );
  await expect(weakness).toHaveValue(MINE);
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(WEAKNESS)).toHaveValue(MINE);
});

test('offers no tone on a delicate question where no AI is connected', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/never',
  });
  await skipTo(panel, GAP);
  await expect(card(panel).getByRole('textbox', { name: GAP })).toBeVisible();
  await expect(card(panel).getByRole('button', { name: 'Make it brief and positive' })).toHaveCount(
    0,
  );
});
