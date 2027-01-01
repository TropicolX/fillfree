import type { BrowserContext, Page } from '@playwright/test';
import { expectKeyboardWalk, SCHEMES, violations } from './accessibility';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { beside, card, SPONSORSHIP, WHY, withPilot, withResume, withSearch } from './panel-page';
import {
  answerBoards,
  cardIn,
  GREENHOUSE,
  GREENHOUSE_STORY,
  LEVER_POSTED,
  LEVER_POSTING,
  LINKEDIN,
  LINKEDIN_PERSON,
  openStandIn,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { TAPS } from './three-taps';

/*
 * The side panel against WCAG 2.2 A and AA (SPEC section 5: contrast in both themes, and a visible
 * focus state on every control): its states from its first look to a form filled, a job saved and
 * someone added to it, a job's posting, and the why and story cards, in light and dark, through axe's rules and the
 * keyboard's walk.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';

/** The side panel at a side panel's width, in `colorScheme`, with `site` showing beside it. */
async function panelIn(
  context: BrowserContext,
  extensionId: string,
  colorScheme: (typeof SCHEMES)[number],
  site: StandIn,
): Promise<{ panel: Page; job: Page }> {
  const panel = await context.newPage();
  await panel.emulateMedia({ colorScheme });
  await panel.setViewportSize({ width: 380, height: 800 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await context.newPage();
  await openStandIn(job, site);
  return { panel, job };
}

/** axe, then the keyboard's walk, on the panel as it rests. */
async function check(panel: Page, where: string) {
  expect.soft(await violations(panel), where).toEqual([]);
  await expectKeyboardWalk(panel, where, 0);
}

/**
 * No AI, and none in the browser, so each card's next step is the same in every run, and a resume
 * read for the form to be filled from.
 */
async function withoutAI(context: BrowserContext, page: Page, extensionId: string) {
  await context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
}

/** The panel beside `site`, filled, at the card for `question`. */
async function atTheCard(
  context: BrowserContext,
  extensionId: string,
  colorScheme: (typeof SCHEMES)[number],
  site: StandIn,
  question: string,
) {
  const { panel } = await panelIn(context, extensionId, colorScheme, site);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/u);
  await skipTo(panel, question);
  return { panel, card: cardIn(panel) };
}

for (const colorScheme of SCHEMES) {
  test(`the side panel from its first look to a form filled passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await withResume(page, extensionId);

    // By itself, with no job beside it.
    const alone = await context.newPage();
    await alone.emulateMedia({ colorScheme });
    await alone.setViewportSize({ width: 380, height: 800 });
    await alone.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(alone.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    await check(alone, `by itself, ${colorScheme}`);
    await alone.close();

    const { panel } = await beside(context, extensionId, {
      before: (opening) => opening.emulateMedia({ colorScheme }),
    });
    await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
    await check(panel, `ready to fill, ${colorScheme}`);

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
    await check(panel, `a question answered with the form’s choices, ${colorScheme}`);

    await card(panel).getByRole('button', { name: 'No' }).click();
    await expect(card(panel).getByRole('heading')).toHaveText(WHY);
    await check(panel, `a question answered in words, ${colorScheme}`);

    await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
    await card(panel).getByRole('button', { name: 'Fill it in' }).click();
    await expect(runStatus(panel)).toHaveText('Filled all 7 fields. Check it before you go on.');
    await check(panel, `filled, with what it did, ${colorScheme}`);
  });

  test(`the side panel saving a job passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await withPilot(page);
    const { panel, job } = await panelIn(context, extensionId, colorScheme, LINKEDIN);
    const save = panel.getByRole('button', { name: 'Save this job' });
    await expect(save).toBeVisible();
    await check(panel, `a job’s page, ${colorScheme}`);

    await save.click();
    await expect(panel.getByText('Saved to your applications.')).toBeFocused();
    await check(panel, `a job saved, ${colorScheme}`);
    await panel.getByRole('button', { name: 'Skip' }).click();
    await expect(
      panel.getByRole('region', { name: 'Harbour Pilot' }).getByText('Fit 69 of 100'),
    ).toBeVisible();
    await check(panel, `a job in your applications, ${colorScheme}`);

    // The next job, now they've used the card once.
    await openStandIn(job, {
      ...LINKEDIN,
      address: 'https://www.linkedin.com/jobs/view/4100000001/',
    });
    await expect(panel.getByRole('region', { name: 'fill it, or save it.' })).toBeVisible();
    await check(panel, `the next job, ${colorScheme}`);
  });

  test(`the side panel adding someone to an application passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await withPilot(page);
    // Applications of theirs already, so there's one to pick for them.
    await withSearch(page);
    const { panel, job } = await panelIn(context, extensionId, colorScheme, LINKEDIN_PERSON);
    const add = panel.getByRole('button', { name: 'Add to an application' });
    await expect(add).toBeVisible();
    await check(panel, `someone’s page, ${colorScheme}`);

    await add.click();
    const theirs = panel.getByRole('region', { name: 'Ama Mensah' });
    await expect(theirs.getByRole('button', { name: 'Add them' })).toBeVisible();
    await check(panel, `adding them, ${colorScheme}`);

    await theirs.getByRole('button', { name: 'Add them' }).click();
    await expect(theirs.getByRole('status')).toBeFocused();
    await check(panel, `them added, ${colorScheme}`);

    await openStandIn(job, LINKEDIN);
    await expect(panel.getByRole('button', { name: 'Save this job' })).toBeVisible();
    await openStandIn(job, LINKEDIN_PERSON);
    await expect(theirs.getByText(/^A contact on/)).toBeVisible();
    await check(panel, `a contact’s page, ${colorScheme}`);
  });

  test(`the side panel beside a job’s posting passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await withPilot(page);
    await answerBoards(context, LEVER_POSTED);
    const { panel } = await panelIn(context, extensionId, colorScheme, LEVER_POSTING);
    await expect(panel.getByRole('region', { name: 'How you fit this job' })).toBeVisible();
    await check(panel, 'a posting and how they fit it');
  });

  test(`the side panel’s why card passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await withoutAI(context, page, extensionId);
    const why = await atTheCard(context, extensionId, colorScheme, GREENHOUSE, WHY);
    await check(why.panel, `the why card, ${colorScheme}`);
    await why.card.getByRole('button', { name: 'The people' }).click();
    await check(why.panel, `the why card, a reason picked, ${colorScheme}`);
    await why.card.getByRole('button', { name: 'Write it' }).click();
    await expect(why.card.getByRole('textbox', { name: 'The answer' })).not.toHaveValue('');
    await check(why.panel, `the why card’s answer, ${colorScheme}`);
  });

  test(`the side panel’s story card passes axe’s WCAG 2.2 A and AA rules and the keyboard’s walk, ${colorScheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await withoutAI(context, page, extensionId);
    const story = await atTheCard(context, extensionId, colorScheme, GREENHOUSE_STORY, LED);
    await check(story.panel, `the story card, ${colorScheme}`);
    await story.card.getByRole('button', { name: 'Something else' }).click();
    await expect(story.card.getByRole('button', { name: 'None of these' })).toBeVisible();
    await check(story.panel, `the story card, its other choices, ${colorScheme}`);
    await story.card.getByRole('button', { name: 'None of these' }).click();
    await expect(story.card.getByRole('textbox')).toBeFocused();
    await check(story.panel, `the story card, in their own words, ${colorScheme}`);
    await story.card.getByRole('button', { name: 'Somewhere else' }).click();
    await expect(story.card.getByRole('group', { name: 'Where was it?' })).toBeVisible();
    await check(story.panel, `the story card, where it was, ${colorScheme}`);
    await story.card.getByRole('button', { name: 'Parcel', exact: true }).click();
    await story.card.getByRole('button', { name: TAPS.about, exact: true }).click();
    await expect(story.card.getByText('2 of 3', { exact: true })).toBeVisible();
    await story.card.getByRole('button', { name: TAPS.about }).click();
    await expect(story.card.getByRole('button', { name: 'Keep it' })).toBeVisible();
    await check(story.panel, `the story card, gone back on, ${colorScheme}`);
    await story.card.getByRole('button', { name: 'Keep it' }).click();
    await story.card.getByRole('button', { name: TAPS.did, exact: true }).click();
    await expect(story.card.getByText('3 of 3', { exact: true })).toBeVisible();
    await check(story.panel, `the story card, how it ended, ${colorScheme}`);
    await story.card.getByRole('button', { name: TAPS.ended, exact: true }).click();
    await expect(story.card.getByRole('textbox', { name: LED })).not.toHaveValue('');
    await check(story.panel, `the story card’s answer, ${colorScheme}`);
  });
}
