import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { ASHBY, cardIn, LEVER, panelBeside, siteSaw, skipCard, type StandIn } from './sites';

/*
 * Boxes ticked from the side panel on the stand-ins for Lever's and Ashby's application pages,
 * each drawn as the real page draws a group of boxes: Lever's are
 * native boxes sharing a name, with no legend; Ashby's are native boxes that lie see-through
 * over the site's own drawing. Nothing reaches a real site, and nothing is submitted.
 */

const LANGUAGES = 'Which languages do you work in?';

/** Skips cards until the one that asks this, which every stand-in asks somewhere after a run. */
async function skipTo(panel: Page, question: string): Promise<void> {
  const heading = cardIn(panel).getByRole('heading');
  for (let skipped = 0; skipped < 20; skipped += 1) {
    await expect(heading).toBeVisible();
    const asked = await heading.innerText();
    if (asked === question) return;
    await skipCard(panel);
    await expect(heading).not.toHaveText(asked);
  }
  throw new Error(`no card asked “${question}”`);
}

/** The words beside each box that's ticked on the page, in the page's order. */
const tickedOn = (job: Page) =>
  job.locator('input[type="checkbox"]:checked').evaluateAll((boxes) =>
    boxes.map((box) => {
      const input = box as HTMLInputElement;
      const label = input.labels?.[0] ?? input.closest('label');
      return (label?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }),
  );

for (const [name, site] of [
  ['Lever', LEVER],
  ['Ashby', ASHBY],
] as const satisfies readonly (readonly [string, StandIn])[]) {
  test(`on ${name}’s stand-in, a group of boxes is asked on a card and ticked on the page`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, site);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await skipTo(panel, LANGUAGES);
    expect(await tickedOn(job)).toEqual([]);

    const boxes = cardIn(panel).getByRole('group', { name: LANGUAGES });
    await boxes.getByText('Swedish').click();
    await boxes.getByText('English').click();
    await cardIn(panel).getByRole('button', { name: 'Fill it in' }).click();

    // Ticked on the page, and no other; the card has moved on.
    await expect.poll(() => tickedOn(job)).toEqual(['English', 'Swedish']);
    await expect(cardIn(panel).getByRole('heading')).not.toHaveText(LANGUAGES);
    await panel.getByRole('button', { name: /^Show all/ }).click();
    await expect(
      panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
    ).toContainText([`Ticked “${LANGUAGES}”`]);

    // And taken back from "Change my last answer", as the site's own boxes are unticked.
    await panel.getByRole('button', { name: 'Change my last answer' }).click();
    await expect(cardIn(panel)).toContainText('You ticked “English” and “Swedish”.');
    await cardIn(panel).getByRole('button', { name: 'Untick them' }).click();
    await expect.poll(() => tickedOn(job)).toEqual([]);
    await expect(cardIn(panel).getByRole('group', { name: LANGUAGES })).toBeVisible();
    expect((await siteSaw(job)).submissions).toBe(0);
  });
}
