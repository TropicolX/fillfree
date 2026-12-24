import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { bankShelf, giveResume } from './onboarding-steps';

/*
 * Stocking up on the Stories page (SPEC 4.14: "dig behind the bullets", the five-minute stories
 * chat that doubles as interview practice, and pasting old letters, answers or reviews, "each
 * confirmed as chips"), in the real extension with no AI connected, so the chips are the story's
 * own clauses. Each way in keeps one story, with a chip taken off first, and the bank holds only
 * the chips left, each confirmed.
 */

const RESUME_TOLD =
  'Two of the crew had never used radar, so I ran drills every night, and both of them passed.';
const PRACTICE_TOLD =
  'Our two leads wanted different dates, so I put both plans side by side, and we went later.';
const FLOOD =
  'When the storm flooded the lower deck, I moved the passengers up in ten minutes, and nobody was hurt.';
const LETTER = `Dear crewing team,\n\n${FLOOD}\n\nWarm wishes`;

/** Reads back what's in the box, takes one chip off, and keeps the rest. */
async function keepWithout(page: Page, chip: string) {
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: `Remove ${chip}` }).click();
  await page.getByRole('button', { name: 'These are right' }).click();
}

const confirmed = (texts: readonly string[]) =>
  texts.map((text, at) => ({ id: `heard-${String(at + 1)}`, text, confirmed: true }));

test('each way in keeps a story only of the chips the person confirmed', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/stories`);

  // "From your resume", the head's main way in on a first visit: the first line, told, without
  // its middle chip.
  await page.getByRole('button', { name: 'Start from your resume' }).click();
  const quoted = page.getByRole('heading', { level: 3, name: /^“/ });
  await expect(quoted).toBeFocused();
  const line = (await quoted.textContent())?.replace(/^“|”$/g, '') ?? '';
  expect(line).not.toBe('');
  await page.getByRole('textbox', { name: 'What’s the story behind this?' }).fill(RESUME_TOLD);
  await keepWithout(page, 'I ran drills every night');
  await page.getByRole('button', { name: 'Done for now' }).click();
  await expect(page.getByText('Kept a story from your resume.')).toBeVisible();

  // Interview practice: the first question, told, without its middle chip. With a story kept, the
  // other ways are under "Bring one in".
  await page.getByRole('button', { name: 'Bring one in' }).click();
  await page.getByRole('menuitem', { name: 'Interview practice', exact: true }).click();
  await page.getByRole('textbox', { name: 'What happened?' }).fill(PRACTICE_TOLD);
  // Beside it, what they've told of what a good answer has.
  const listensFor = page.getByRole('region', { name: 'What interviewers listen for' });
  await expect(listensFor.getByText('How it ended')).toBeVisible();
  await expect(listensFor.getByRole('listitem').filter({ hasText: ': it has it' })).toHaveCount(4);
  await keepWithout(page, 'I put both plans side by side');
  await page.getByRole('button', { name: 'Done for now' }).click();
  await expect(page.getByText('Kept a story from interview practice.')).toBeVisible();

  // "From a letter or review": the story found in a letter, without its middle chip.
  await page.getByRole('button', { name: 'Bring one in' }).click();
  await page.getByRole('menuitem', { name: 'From a letter or review', exact: true }).click();
  await page.getByRole('textbox', { name: 'Paste it here' }).fill(LETTER);
  await page.getByRole('button', { name: 'Find the stories' }).click();
  await expect(page.getByRole('textbox', { name: 'The story' })).toHaveValue(FLOOD);
  await keepWithout(page, 'I moved the passengers up in ten minutes');
  await expect(page.getByText('Kept a story from what you pasted.')).toBeVisible();

  // Three stories, one from each way in, each of only the chips left: none has the chip taken off.
  await expect.poll(() => bankShelf(page, 'stories')).toHaveLength(3);
  expect(await bankShelf(page, 'stories')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        label: line,
        words: RESUME_TOLD,
        facts: confirmed(['Two of the crew had never used radar', 'both of them passed']),
        source: 'typed',
      }),
      expect.objectContaining({
        label: 'Our two leads wanted different dates',
        words: PRACTICE_TOLD,
        facts: confirmed(['Our two leads wanted different dates', 'we went later']),
        source: 'typed',
      }),
      expect.objectContaining({
        label: 'When the storm flooded the lower deck',
        words: FLOOD,
        facts: confirmed(['When the storm flooded the lower deck', 'nobody was hurt']),
        source: 'imported',
      }),
    ]),
  );
});
