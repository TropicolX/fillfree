import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import {
  answerBoards,
  cardIn,
  GREENHOUSE,
  panelBeside,
  runStatus,
  siteSaw,
  skipCard,
} from './sites';

/*
 * The company's hooks on the why card (SPEC 4.14, "Company research for "why us"": "The person
 * ticks only the hooks that are true for them, and "why us" answers use their ticks"), beside the
 * Greenhouse stand-in. The job's posting is read from its board for them, with no AI, so they're
 * in the posting's own words. The board is a stand-in too: nothing reaches the real one.
 */

const GREENHOUSE_JOB = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100';
const WHY = 'What draws you to working on the water?';

/** A made-up posting, as Greenhouse's board gives one: its HTML, with its marks escaped. */
const POSTING = [
  '<p>We keep 12 islands connected all year, in any weather.</p>',
  '<h3>About the role</h3>',
  '<p>You will crew the night crossings.</p>',
  '<h3>Benefits</h3>',
  '<ul><li>A four-day week</li><li>Single cabins on long crossings</li></ul>',
]
  .join('')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

test('offers the posting’s hooks on the why card, and the answer has their ticks and line, never an unticked one', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await answerBoards(context, { [GREENHOUSE_JOB]: { content: POSTING } });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const heading = cardIn(panel).getByRole('heading');
  while ((await heading.textContent()) !== WHY) await skipCard(panel);

  // The company's own words, none ticked; the role's aren't the company's.
  const hooks = cardIn(panel)
    .getByRole('group', { name: 'Which of these matter to you?' })
    .getByRole('checkbox');
  const offered = [
    '“We keep 12 islands connected all year, in any weather.”',
    '“A four-day week”',
    '“Single cabins on long crossings”',
  ];
  await expect(hooks).toHaveCount(offered.length);
  for (const [at, name] of offered.entries()) {
    await expect(hooks.nth(at)).toHaveAccessibleName(name);
    await expect(hooks.nth(at)).not.toBeChecked();
  }

  // One ticked, by its words, as a person does: the box's input is hidden; and their own line.
  await cardIn(panel).getByText('“A four-day week”', { exact: true }).click();
  await cardIn(panel)
    .getByRole('textbox', { name: 'In your own words (optional)' })
    .fill('I grew up on the island ferries');
  await cardIn(panel).getByRole('button', { name: 'Write it' }).click();
  const answer = 'What stands out to me is a four-day week. I grew up on the island ferries.';
  await expect(cardIn(panel).getByRole('textbox', { name: 'The answer' })).toHaveValue(answer);
  await cardIn(panel).getByRole('button', { name: 'Use this' }).click();

  // Into the form as drafted: the two they didn't tick aren't in it.
  await expect(job.getByLabel(WHY)).toHaveValue(answer);
  const given = await job.getByLabel(WHY).inputValue();
  expect(given).not.toMatch(/12 islands|cabins/i);
  expect((await siteSaw(job)).submissions).toBe(0);
});
