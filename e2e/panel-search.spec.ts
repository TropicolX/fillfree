import { expect, test } from './fixtures';
import { readStore } from './storage';
import { beside, card, PORT, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * The side panel searching a box that lists only what's typed into it, on a page
 * served by the test under a real applicant-tracking hostname: nothing reaches the real site, and
 * nothing is ever submitted.
 */

test('a box that lists only what’s typed into it is searched from its card, and the pick goes in', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/search',
  });
  const box = job.locator('#port');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 1 of 2 fields. 1 left for you.');

  // Opened ahead of its card, it showed nothing: its card searches it, and says what that does.
  await expect(card(panel).getByRole('heading')).toHaveText(PORT);
  await expect(card(panel)).toContainText(
    'fillfree types this into the form’s own box to search it.',
  );
  await card(panel).getByRole('textbox', { name: PORT }).fill('Atlantis');
  await card(panel).getByRole('button', { name: 'Search' }).click();
  await expect(card(panel)).toContainText('Nothing found for “Atlantis”. Try other words.');
  await expect(box).toHaveValue('');

  await card(panel).getByRole('textbox', { name: PORT }).fill('Port');
  await card(panel).getByRole('button', { name: 'Search' }).click();
  const found = card(panel).getByRole('group', { name: 'What the form found for “Port”' });
  await expect(found.getByRole('button')).toHaveText([
    'Portsmouth',
    'Portland, Maine',
    'Port Talbot',
  ]);
  // A search fills nothing: the words are out of the page's box again.
  await expect(box).toHaveValue('');

  await found.getByRole('button', { name: 'Portland, Maine' }).click();

  await expect(box).toHaveValue('Portland, Maine');
  await expect(runStatus(panel)).toHaveText('Filled all 2 fields. Check it before you go on.');
  await expect(card(panel)).toHaveCount(0);
  await expect(
    panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
  ).toContainText([`Filled in “${PORT}”`]);
  // Gone back to, the card says where such a box is changed, and keeping it puts the card away.
  await panel.getByRole('button', { name: 'Change my last answer' }).click();
  await expect(card(panel)).toContainText(
    'You answered “Portland, Maine”. To change it, change it in the form’s own box on the page.',
  );
  await expect(card(panel).getByRole('button', { name: 'Search' })).toHaveCount(0);
  await card(panel).getByRole('button', { name: 'Keep it' }).click();
  await expect(card(panel)).toHaveCount(0);
  await expect(box).toHaveValue('Portland, Maine');
  // Kept for the next form, as the pick is called.
  const kept = await Promise.all(
    ((await readStore(page, 'fillfree', 'bank')) as string[]).map(
      (key) =>
        readStore(page, 'fillfree', 'bank', key) as Promise<{ question?: string; words: string }>,
    ),
  );
  expect(
    kept
      .filter(({ question }) => question !== undefined)
      .map(({ question, words }) => [question, words]),
  ).toEqual([[PORT, 'Portland, Maine']]);
});
