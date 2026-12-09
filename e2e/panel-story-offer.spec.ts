import { expect, test } from './fixtures';
import { bankShelf, giveResume } from './onboarding-steps';
import { cardIn, GREENHOUSE, panelBeside, runStatus, skipCard } from './sites';

/*
 * "Keep this as a story?" in the side panel (SPEC 4.14's passive capture: "when a typed answer
 * or an edit to a draft contains a new fact, fillfree offers "save this as a story?" with one
 * tap"), beside the Greenhouse stand-in. Its "What draws you to working on the water?" is typed
 * on its own card, with a fact the resume doesn't hold.
 */

const WHY = 'What draws you to working on the water?';
const FACT = 'Last winter I trained 4 new deckhands on the radar';
const TYPED = `The night crossings are the best part. ${FACT}.`;

test('offers the new fact in a typed answer, and keeps a story of it with one tap', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const heading = cardIn(panel).getByRole('heading');
  while ((await heading.textContent()) !== WHY) await skipCard(panel);

  // Typed on the question's own card, and put into the form.
  await cardIn(panel).getByRole('button', { name: 'I’ll type it myself' }).click();
  await cardIn(panel).getByRole('textbox', { name: WHY }).fill(TYPED);
  await cardIn(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue(TYPED);

  // The fact is offered, as they wrote it, and one tap keeps it.
  const offer = panel.getByRole('region', { name: 'Keep this as a story?' });
  await expect(offer.getByRole('listitem')).toHaveText([`“${FACT}”`]);
  expect(await bankShelf(panel, 'stories')).toEqual([]);
  await offer.getByRole('button', { name: 'Keep it' }).click();
  await expect(panel.getByRole('heading', { name: 'Kept as a story' })).toBeVisible();

  // One story, of that fact, confirmed, as typed.
  await expect.poll(() => bankShelf(panel, 'stories')).toHaveLength(1);
  expect(await bankShelf(panel, 'stories')).toEqual([
    expect.objectContaining({
      shelf: 'stories',
      label: FACT,
      words: `${FACT}.`,
      facts: [{ id: 'fact-1', text: FACT, confirmed: true }],
      source: 'typed',
      profileId: null,
    }),
  ]);
});
