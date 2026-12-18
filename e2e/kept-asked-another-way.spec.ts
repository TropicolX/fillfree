import { expect } from './fixtures';
import { setUp, test } from './agent-setup';
import { beside, card, WHY } from './panel-page';
import { KEPT } from './reused-answers';
import { runStatus } from './sites';
import { putRecord } from './storage';

/*
 * An answer kept from an earlier form, offered on the side panel's card of a question asked in
 * other words, as the person's AI matched the two (SPEC 4.2's saved answers "reused by autofill
 * and Ask AI"; DESIGN 7, "Earlier answers to a question asked another way"). The real extension
 * and its side panel, with the stand-in for OpenRouter as their AI.
 */

const THEN = 'Why do you want to work on the water?';
const WORDS = 'The tides, and the people who rely on the crossings.';

test('offers an answer kept for a question asked another way on its card, and puts it in at the press', async ({
  context,
  page,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', {
    ...KEPT,
    id: 'answer-then',
    question: THEN,
    words: WORDS,
    company: null,
  });
  openRouter.matches = [{ now: 1, earlier: 1 }];

  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/questions',
  });
  // One request, with questions only: no answer of theirs goes to their AI.
  await expect.poll(() => openRouter.seen.matchRequests.length).toBe(1);
  const sent = JSON.stringify(openRouter.seen.matchRequests);
  expect(sent).toContain(WHY);
  expect(sent).toContain(THEN);
  expect(sent).not.toContain(WORDS);

  await expect(runStatus(panel)).toHaveText('Nothing here fillfree can fill. 2 left for you.');
  await card(panel).getByRole('button', { name: 'No' }).click();

  // The question about the water, with what they answered to the earlier one in its box, saying
  // which question that was. Nothing is in the page until they press.
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);
  await expect(card(panel).getByRole('textbox', { name: WHY })).toHaveValue(WORDS);
  await expect(card(panel)).toContainText(
    `Your answer to “${THEN}” is in the box. Change it, or fill it in as it is.`,
  );
  await expect(job.getByLabel(WHY)).toHaveValue('');
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue(WORDS);
  await expect(card(panel)).toHaveCount(0);
});
