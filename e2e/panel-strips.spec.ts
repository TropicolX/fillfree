import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { idsOn, setUp, test } from './agent-setup';
import { expect } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import { beside, card, SPONSORSHIP, WHY, withNewJobs, withResume, withSearch } from './panel-page';
import {
  answerBoards,
  cardIn,
  EMPLOYER_FORM,
  GREENHOUSE,
  GREENHOUSE_STORY,
  LINKEDIN,
  LINKEDIN_PERSON,
  openStandIn,
  panelBeside,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { LED, TOLD, toldToItsEnd, withTheirAi } from './story-with-ai';
import { live, moment, type Strip } from './strips';
import { PRESSABLE_ICON, pressIcon } from './toolbar';

/*
 * Strips of what moves in the side panel (SPEC 5, "Every screen and key state ... is
 * screenshotted"): the walks of its gallery (e2e/panel-gallery.spec.ts), each press shot before,
 * at fixed times after, and settled, light, the panel 480 by 900, with the motion on. It runs only
 * when asked, with somewhere to put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/panel-strips.spec.ts
 *
 * Each strip is a folder under "strips/panel", its frames named in order (e2e/strips.ts).
 */

const OUT = process.env['GALLERY_DIR'];

test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');

/** The times an entrance or a glide is shot at, and those of a quick fade. */
const GLIDE = [0, 80, 160, 320] as const;
const QUICK = [0, 40, 80, 160] as const;
/** A pick seen taken, then the next step coming in, in real time: a timer hands the pick on. */
const TAKEN = [0, 120, 300, 400, 480, 640] as const;
/** A form filled: the fields ticking in, then the card for what's left. */
const FILL = [0, 150, 300, 600, 900, 1500] as const;
/** The last answer filled, then the form's view settling on what's done. */
const FILLED = [0, 200, 400, 700, 1000, 1500] as const;
/** An answer written: the words coming in. */
const WRITTEN = [0, 300, 700, 1100, 1500, 1900, 2400] as const;
/** One card taking another's place, in real time, and what comes on it. */
const ANSWERED = [0, 100, 200, 400, 600, 800, 1200] as const;
/** The agent's run, in real time: it works in the background while the panel shows it. */
const RUN = [0, 200, 400, 600, 800, 1000] as const;

/** A strip of the panel's window. */
const strip = (panel: Page, name: string): Strip => ({
  page: panel,
  folder: join(OUT ?? '', 'strips', 'panel'),
  name,
});

/** The panel's window as the strips are shot: light, 480 by 900, the motion on. */
async function inWindow(panel: Page) {
  await panel.setViewportSize({ width: 480, height: 900 });
  await panel.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  panel.setDefaultTimeout(10_000);
}

/** The side panel, shot as the strips are, with `site` showing beside it. */
async function panelWith(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
): Promise<{ panel: Page; job: Page }> {
  const panel = await context.newPage();
  await inWindow(panel);
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await context.newPage();
  await openStandIn(job, site);
  return { panel, job };
}

test('strips of the panel from its first look to a form filled', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await withResume(page, extensionId);
  const alone = await context.newPage();
  await inWindow(alone);
  await alone.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(alone.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  await moment(
    strip(alone, 'alone-put-away'),
    () => alone.getByRole('button', { name: 'Hide Finish setting up' }).click(),
    GLIDE,
  );
  await moment(
    strip(alone, 'alone-undo'),
    () => alone.getByRole('button', { name: 'Undo' }).click(),
    GLIDE,
  );
  await alone.close();

  // As in the gallery: applications on the go, so the form's finish has the week's meter, and new
  // jobs; someone with applications has used the panel.
  await withSearch(page);
  await withNewJobs(page);
  await putSetting(page, 'formUsed', true);
  const { panel } = await beside(context, extensionId, { width: 480, before: inWindow });
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
  await live(
    strip(panel, 'fill'),
    () => panel.getByRole('button', { name: 'Fill it' }).click(),
    FILL,
  );
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await moment(
    strip(panel, 'card-next'),
    () => card(panel).getByRole('button', { name: 'No' }).click(),
    GLIDE,
  );
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);
  await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
  await live(
    strip(panel, 'filled'),
    () => card(panel).getByRole('button', { name: 'Fill it in' }).click(),
    FILLED,
  );
  await expect(runStatus(panel)).toHaveText('Filled all 7 fields. Check it before you go on.');

  // The next form, now they've had one filled: their contact details as one row, then shown.
  await panel.close();
  const again = await beside(context, extensionId, { width: 480, before: inWindow });
  await expect(runStatus(again.panel)).toHaveText('Ready to fill 7 of 7 fields.');
  await moment(
    strip(again.panel, 'ready-again-shown'),
    () => again.panel.getByRole('button', { name: 'Show them' }).click(),
    GLIDE,
  );
});

test('strips of the panel saving a job and adding someone to it', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await withResume(page, extensionId);
  await withSearch(page);
  const { panel, job } = await panelWith(context, extensionId, LINKEDIN);
  const save = panel.getByRole('button', { name: 'Save this job' });
  await expect(save).toBeVisible();
  await moment(strip(panel, 'job-save'), () => save.click(), GLIDE);
  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  await moment(
    strip(panel, 'job-skip'),
    () => panel.getByRole('button', { name: 'Skip' }).click(),
    GLIDE,
  );

  // Someone's profile opened beside it: the panel follows the page.
  await moment(strip(panel, 'person-arrives'), () => openStandIn(job, LINKEDIN_PERSON), GLIDE);
  const add = panel.getByRole('button', { name: 'Add to an application' });
  await expect(add).toBeVisible();
  await moment(strip(panel, 'person-add'), () => add.click(), GLIDE);
  const adding = panel.getByRole('region', { name: 'Ama Mensah' });
  await moment(
    strip(panel, 'person-added'),
    () => adding.getByRole('button', { name: 'Add them' }).click(),
    GLIDE,
  );
  await moment(
    strip(panel, 'person-undo'),
    () => adding.getByRole('button', { name: 'Undo' }).click(),
    GLIDE,
  );
  await moment(
    strip(panel, 'person-cancel'),
    () => adding.getByRole('button', { name: 'Cancel' }).click(),
    GLIDE,
  );
});

test('strips of the panel answering the why and story cards', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(240_000);
  // No AI, and none in the browser, so each card's next step is the same in every run.
  await context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');

  /** The panel beside `site`, filled, at the card for `question`. */
  const atTheCard = async (site: StandIn, question: string) => {
    const { panel } = await panelWith(context, extensionId, site);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/u);
    await skipTo(panel, question);
    return { panel, card: cardIn(panel) };
  };

  const why = await atTheCard(GREENHOUSE, WHY);
  await moment(
    strip(why.panel, 'why-pick'),
    () => why.card.getByRole('button', { name: 'The mission' }).click(),
    GLIDE,
  );
  for (const chip of ['The people', 'Growth']) {
    await why.card.getByRole('button', { name: chip }).click();
  }
  await why.card
    .getByRole('textbox', { name: 'In your own words (optional)' })
    .fill(
      'I’ve designed tools for delivery crews and want to work closer to the people who use them',
    );
  await moment(
    strip(why.panel, 'why-write'),
    () => why.card.getByRole('button', { name: 'Write it' }).click(),
    WRITTEN,
  );
  await expect(why.card.getByRole('textbox', { name: 'The answer' })).not.toHaveValue('');
  await why.panel.close();

  const story = await atTheCard(GREENHOUSE_STORY, LED);
  await moment(
    strip(story.panel, 'story-more'),
    () => story.card.getByRole('button', { name: 'More for this question' }).click(),
    QUICK,
  );
  await story.panel.keyboard.press('Escape');
  await expect(story.panel.getByRole('menu')).toHaveCount(0);
  await live(
    strip(story.panel, 'story-kind'),
    () => story.card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click(),
    TAKEN,
  );
  await live(
    strip(story.panel, 'story-where'),
    () => story.card.getByRole('button', { name: 'Parcel' }).click(),
    TAKEN,
  );
  await moment(
    strip(story.panel, 'story-back'),
    () => story.card.getByRole('button', { name: 'Back' }).click(),
    GLIDE,
  );
  await story.card.getByRole('button', { name: 'Keep it' }).click();
  await story.card
    .getByLabel('Tell me what happened, like you’d tell a friend.')
    .fill(
      'A week before the holiday rush the driver app’s route screen kept crashing, and the lead who owned it was off sick',
    );
  await moment(
    strip(story.panel, 'story-part'),
    () => story.card.getByRole('button', { name: 'Next' }).click(),
    GLIDE,
  );
  await story.card
    .getByRole('textbox', { name: 'What was your part?' })
    .fill(
      'I ran a short call each morning with the two engineers and redrew the screen to load one stop at a time',
    );
  await moment(
    strip(story.panel, 'story-ending'),
    () => story.card.getByRole('button', { name: 'Next' }).click(),
    GLIDE,
  );
  // In real time: a timer hands the last pick on, and the answer comes after it.
  await live(
    strip(story.panel, 'story-answer'),
    () => story.card.getByRole('button', { name: 'Shipped on time' }).click(),
    ANSWERED,
  );
  await expect(story.card.getByRole('textbox', { name: LED })).not.toHaveValue('');
});

test.describe('with their AI', () => {
  test.use({ grantedSites: [API_SITES.anthropic] });

  test('strips of a story while their AI works on it', async ({ context, page, extensionId }) => {
    test.setTimeout(240_000);
    await withTheirAi(context, page, extensionId);
    const { panel } = await panelWith(context, extensionId, GREENHOUSE_STORY);
    const { card, answers } = await toldToItsEnd(panel);
    /** Their AI's answer, timed as a press is. */
    const answered = async () => {
      await panel.evaluate(() => {
        if (window.strip !== undefined) window.strip.pressed = performance.now();
      });
      answers();
    };
    await live(
      strip(panel, 'story-ai-reading'),
      () => card.getByRole('button', { name: 'Shipped on time' }).click(),
      WRITTEN,
    );
    await live(strip(panel, 'story-ai-heard'), answered, TAKEN);
    await expect(card.getByRole('list', { name: 'What I heard' })).toBeVisible();
    await live(
      strip(panel, 'story-ai-writing'),
      () => card.getByRole('button', { name: 'These are right' }).click(),
      ANSWERED,
    );
    await live(strip(panel, 'story-ai-written'), answered, WRITTEN);
    await expect(card.getByRole('textbox', { name: LED })).toHaveValue(TOLD);
  });
});

test('strips of the panel running the agent and taking it back', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
      location: { name: 'Oslo, Norway' },
    },
  });
  // A week under way against a goal, as in the panel's gallery.
  await withSearch(page);
  await putSetting(page, 'weeklyGoal', 5);
  await putSetting(page, 'filledBefore', true);
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
  await inWindow(panel);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/u);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    {
      action: 'fill',
      id: why,
      value:
        'I grew up by the harbour and spent three summers crewing the ferries, so the water is the part of the job I already know. Piloting would let me use that every day.',
    },
    { action: 'click', id: submit },
  );
  await live(
    strip(panel, 'agent-run'),
    () => panel.getByRole('button', { name: 'Fill and answer with my AI' }).click(),
    RUN,
  );
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await moment(
    strip(panel, 'agent-undo'),
    () => panel.getByRole('button', { name: 'Undo the fill' }).click(),
    GLIDE,
  );
  await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
});

test.describe(() => {
  test.use({ browserArgs: PRESSABLE_ICON });

  test('strips of the panel asking to be allowed on a site', async ({
    context,
    page,
    extensionId,
  }) => {
    test.setTimeout(120_000);
    await withResume(page, extensionId);
    await withSearch(page);
    const { panel } = await panelBeside(context, extensionId, EMPLOYER_FORM);
    await inWindow(panel);
    await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    // The browser's prompt, answered no in the panel: a test can't reach the prompt itself.
    await panel.evaluate(() => {
      chrome.permissions.request = () => Promise.resolve(false);
    });
    await moment(
      strip(panel, 'allow-ask'),
      () => pressIcon(context, extensionId, EMPLOYER_FORM.address),
      GLIDE,
    );
    await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await moment(
      strip(panel, 'allow-refused'),
      () => panel.getByRole('button', { name: 'Allow this site' }).click(),
      GLIDE,
    );
    await expect(
      panel.getByRole('heading', { name: 'fillfree isn’t allowed here.' }),
    ).toBeVisible();
  });
});
