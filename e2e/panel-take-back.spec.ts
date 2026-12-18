import { expect, test } from './fixtures';
import { beside, card, SPONSORSHIP, WHY, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * Taking back what was put into an application's page from the side panel (SPEC 5's trust
 * item, "can stop or undo it"): a run's fill undone, and the last answer given on a card
 * changed. Nothing is ever submitted.
 */

test('“Undo the fill” takes out what fillfree filled, leaves what’s the person’s, and the form can be filled again', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);
  const files = () =>
    job
      .locator('#resume')
      .evaluate((input: HTMLInputElement) => [...(input.files ?? [])].map(({ name }) => name));
  // Nothing to undo before a run.
  await expect(panel.getByRole('button', { name: 'Undo the fill' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');
  // The person changes one of fillfree's answers on the page, and gives one of their own on a card.
  await job.getByLabel('First Name').fill('Al');
  await card(panel).getByRole('button', { name: 'No' }).click();
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('0');

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  // What fillfree filled is out, the file too; what they changed and what they answered stay.
  await expect(job.getByLabel('Last Name')).toHaveValue('');
  await expect(job.getByLabel('Email')).toHaveValue('');
  await expect(job.getByLabel('Phone')).toHaveValue('');
  expect(await files()).toEqual([]);
  await expect(job.getByLabel('First Name')).toHaveValue('Al');
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('0');
  await expect(panel.getByText('Took out what fillfree filled.')).toBeVisible();
  // The form as it stands is ready for a run again, with nothing left to undo.
  await expect(runStatus(panel)).toHaveText('Ready to fill 4 of 7 fields.');
  await expect(panel.getByRole('button', { name: 'Undo the fill' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(job.getByLabel('Last Name')).toHaveValue('Rivera');
  await expect(job.getByLabel('First Name')).toHaveValue('Al');
  expect(await files()).toEqual(['alex-rivera.pdf']);
});

test('“Change my last answer” brings the question back with what was answered, and the new answer goes in over it', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);
  const change = panel.getByRole('button', { name: 'Change my last answer' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');
  // Nothing to go back to until a card has been answered.
  await expect(change).toHaveCount(0);
  await card(panel).getByRole('button', { name: 'No' }).click();
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('0');
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);

  await change.click();

  // The question is back, with what they answered, and the way out is to keep it.
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await expect(card(panel).getByRole('heading')).toBeFocused();
  await expect(card(panel)).toContainText('You answered “No”. Choose again, or keep it.');
  await expect(card(panel).getByRole('button', { name: 'Keep it' })).toBeVisible();
  await card(panel).getByRole('button', { name: 'Yes' }).click();

  // The other answer is in the form, nothing more is counted, and the cards go on.
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('1');
  await expect(runStatus(panel)).toHaveText('Filled 6 of 7 fields. 1 left for you.');
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);

  // Gone back to and kept, it stays as it is.
  await change.click();
  await expect(card(panel)).toContainText('You answered “Yes”.');
  await card(panel).getByRole('button', { name: 'Keep it' }).click();
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('1');
  // The two ways to take something back sit apart, side by side or one under the other, at the
  // panel's narrowest too.
  await panel.setViewportSize({ width: 320, height: 800 });
  const [undoBox, changeBox] = await Promise.all([
    panel.getByRole('button', { name: 'Undo the fill' }).boundingBox(),
    change.boundingBox(),
  ]);
  if (undoBox === null || changeBox === null) throw new Error('A way to take back is missing.');
  const apart =
    changeBox.x - (undoBox.x + undoBox.width) >= 8 || changeBox.y >= undoBox.y + undoBox.height;
  expect(apart).toBe(true);
});
