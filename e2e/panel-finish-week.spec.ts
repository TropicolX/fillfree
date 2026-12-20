import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { beside, card, SPONSORSHIP, WHY, withResume } from './panel-page';
import { runStatus } from './sites';
import { readStore } from './storage';

/*
 * The week on the side panel's finish card, on the built extension (DESIGN 7, "The finish", its
 * week): once a fill leaves nothing for them, "I sent it" and the week against the goal; pressed,
 * the card says it went, the week counts it, and the application is kept as sent by them.
 */

test('the finish card offers “I sent it”, and pressed, the application is kept as sent and the week counts it', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await putSetting(page, 'weeklyGoal', 5);
  const { panel } = await beside(context, extensionId);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await card(panel).getByRole('button', { name: 'No' }).click();
  await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(runStatus(panel)).toHaveText('Filled all 7 fields. Check it before you go on.');

  const finish = panel.locator('[data-finish]');
  const sentIt = finish.getByRole('button', { name: 'I sent it' });
  await expect(sentIt).toBeVisible();
  await expect(finish.getByText('0 of 5 sent this week')).toBeVisible();

  await sentIt.click();
  // The same status, on the card: what was done, over what's theirs now.
  await expect(finish.getByRole('status')).toHaveText('Sent. It counts toward this week.');
  await expect(finish.getByText('1 of 5 sent this week')).toBeVisible();
  await expect(sentIt).toHaveCount(0);
  await expect(panel.getByRole('heading', { level: 1 })).toBeFocused();

  // Kept as sent by them, the fill's application, now.
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  const kept = await Promise.all(ids.map((id) => readStore(page, 'fillfree', 'records', id)));
  expect(kept).toEqual([expect.objectContaining({ stage: 'applied', sentBy: 'person' })]);
});
