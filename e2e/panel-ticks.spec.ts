import { expect, test } from './fixtures';
import { readStore } from './storage';
import { beside, card, CONSENT, USED, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * The side panel asking about boxes a form wants ticked (SPEC 4.7's checkboxes): a group ticked
 * on its card and a consent ticked at a press, both on the page itself, and a tick taken back.
 * The page is served by the test under a real applicant-tracking hostname; nothing reaches the
 * real site, and nothing is ever submitted.
 */

test('boxes a form wants ticked are asked on cards, ticked on the page, and a tick can be taken back', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/boxes',
  });
  const box = (name: string) => job.locator(`input[name="${name}"]`);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 1 of 3 fields. 2 left for you.');

  // The group first: ticked on the card, as many as apply, and sent together.
  await expect(card(panel).getByRole('heading')).toHaveText(USED);
  const boxes = card(panel).getByRole('group', { name: USED });
  await expect(boxes.getByRole('checkbox')).toHaveCount(3);
  // Pressed before a box is ticked, it says so and sends nothing.
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(card(panel).getByText('Tick one or more first.')).toBeVisible();
  await expect(boxes.getByRole('checkbox', { name: 'Radar' })).toBeFocused();
  await boxes.getByText('Radar').click();
  await boxes.getByText('Paper charts').click();
  // Nothing is ticked on the page until they say.
  await expect(box('radar')).not.toBeChecked();
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(box('radar')).toBeChecked();
  await expect(box('sonar')).not.toBeChecked();
  await expect(box('charts')).toBeChecked();

  // Then the consent, in the box's own words: one press ticks it.
  await expect(card(panel).getByRole('heading')).toHaveText(CONSENT);
  await expect(card(panel).getByRole('heading')).toBeFocused();
  await expect(box('agree')).not.toBeChecked();
  await card(panel).getByRole('button', { name: 'Tick this box' }).click();
  await expect(box('agree')).toBeChecked();
  await expect(runStatus(panel)).toHaveText('Filled all 3 fields. Check it before you go on.');
  await expect(card(panel)).toHaveCount(0);
  await expect(
    panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
  ).toContainText([`Ticked “${USED}”`, `Ticked “${CONSENT}”`]);

  // A tick is taken back, not changed: its card says what was ticked, and offers to untick it.
  await panel.getByRole('button', { name: 'Change my last answer' }).click();
  await expect(card(panel).getByRole('heading')).toHaveText(CONSENT);
  await expect(card(panel)).toContainText('You ticked this box. Untick it, or keep it.');
  await card(panel).getByRole('button', { name: 'Untick it' }).click();
  await expect(box('agree')).not.toBeChecked();
  // Asked afresh, counted again as theirs, and no longer told of.
  await expect(card(panel).getByRole('button', { name: 'Tick this box' })).toBeVisible();
  await expect(runStatus(panel)).toHaveText('Filled 2 of 3 fields. 1 left for you.');
  await expect(
    panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
  ).not.toContainText([`Ticked “${CONSENT}”`]);
  // The group's ticks are as they were.
  await expect(box('radar')).toBeChecked();

  // Nothing of a tick is kept for the next form.
  const kept = await Promise.all(
    ((await readStore(page, 'fillfree', 'bank')) as string[]).map(
      (key) => readStore(page, 'fillfree', 'bank', key) as Promise<{ question?: string }>,
    ),
  );
  expect(kept.filter(({ question }) => question !== undefined)).toEqual([]);
});
