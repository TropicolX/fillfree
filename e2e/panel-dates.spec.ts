import { expect, test } from './fixtures';
import { beside, card, SAILED, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * The side panel asking a date the form leaves, on a page served by the test
 * under a real applicant-tracking hostname: nothing reaches the real site, and nothing is ever
 * submitted.
 */

test('a date the form leaves is asked in the browser’s own date box, and one it can’t take is said in words', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/date',
  });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 1 of 2 fields. 1 left for you.');

  await expect(card(panel).getByRole('heading')).toHaveText(SAILED);
  const box = card(panel).getByLabel(SAILED);
  await expect(box).toHaveAttribute('type', 'date');

  // Earlier than the form takes: said in words, and nothing goes in.
  await box.fill('2026-11-03');
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  // In the browser's language: "1 December 2026", "December 1, 2026" in American English.
  const earliest = await panel.evaluate(() =>
    new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date('2026-12-01T00:00:00Z'),
    ),
  );
  await expect(card(panel)).toContainText(`This field takes a date no earlier than ${earliest}.`);
  await expect(job.locator('#sailed')).toHaveValue('');

  await box.fill('2026-12-05');
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();

  await expect(job.locator('#sailed')).toHaveValue('2026-12-05');
  await expect(runStatus(panel)).toHaveText('Filled all 2 fields. Check it before you go on.');
  await expect(card(panel)).toHaveCount(0);
});
