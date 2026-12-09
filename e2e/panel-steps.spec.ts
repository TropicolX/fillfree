import { expect, test } from './fixtures';
import { beside, WHY, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * A form of several pages at one address: "Next" puts the next page's questions
 * where the last page's were, with nothing loaded and no new address, as Workday's steps and
 * LinkedIn's Easy Apply do. A gap still open is written as what should be true and marked as
 * expected to fail, so it turns into a failure to clear the day it's fixed.
 */

const STEPS = '/practice-studio/jobs/4100/steps';

test('fills the first page of a form of several, and “Next” on the page shows the second', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, { path: STEPS });

  await expect(runStatus(panel)).toHaveText('Ready to fill 3 of 3 fields.');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled all 3 fields\./);
  await expect(job.getByLabel('Email')).toHaveValue('alex.rivera@example.com');

  const address = job.url();
  await job.getByRole('button', { name: 'Next' }).click();

  // The second page's questions where the first's were, at the same address.
  await expect(job.getByLabel('Phone')).toBeVisible();
  await expect(job.getByLabel(WHY)).toBeVisible();
  await expect(job.getByLabel('Email')).toHaveCount(0);
  expect(job.url()).toBe(address);
});

test('after “Next”, the panel offers what goes in on the form’s second page', async ({
  context,
  page,
  extensionId,
}) => {
  // "Next" loads nothing and keeps the address: fillfree's script on the page tells the panel.
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, { path: STEPS });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled all 3 fields\./);

  await job.getByRole('button', { name: 'Next' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to fill 1 of 2 fields.');
  const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
  await expect(proposed).toContainText([/^Phone/]);
});

test('once the first page is filled, the panel says to check it before going on, not to submit', async ({
  context,
  page,
  extensionId,
}) => {
  // The form goes on with "Next" here, and ends with a submit elsewhere: the words fit both.
  await withResume(page, extensionId);
  const { panel } = await beside(context, extensionId, { path: STEPS });
  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText('Filled all 3 fields. Check it before you go on.');
});

test('reads the second page when “Next” is pressed as soon as the panel first shows the first', async ({
  context,
  page,
  extensionId,
}) => {
  // As a page loads the panel makes several looks, and the older ones are dropped when they
  // answer. One that reads the page after "Next" mustn't hide the change from fillfree's script.
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, { path: STEPS });
  await expect(runStatus(panel)).toHaveText('Ready to fill 3 of 3 fields.');

  await job.getByRole('button', { name: 'Next' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to fill 1 of 2 fields.');
});
