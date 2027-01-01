import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { SCHEMES } from './accessibility';
import { idsOn, setUp, test } from './agent-setup';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect } from './fixtures';
import { giveResume, putSetting, settled, storedSetting } from './onboarding-steps';
import {
  beside,
  card,
  CHARTS,
  SPONSORSHIP,
  WHY,
  withNewJobs,
  withPilot,
  withResume,
  withSearch,
} from './panel-page';
import {
  answerBoards,
  cardIn,
  EMPLOYER_FORM,
  GREENHOUSE,
  GREENHOUSE_STORY,
  LEVER_POSTED,
  LEVER_POSTING,
  LINKEDIN,
  LINKEDIN_PERSON,
  openStandIn,
  panelBeside,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { LED, TOLD, toldToItsEnd, withTheirAi } from './story-with-ai';
import { PRESSABLE_ICON, pressIcon } from './toolbar';

/*
 * The side panel's gallery (SPEC 5, "Every screen and key state ... is screenshotted"): the
 * states it shows beside a page, at its narrowest (320) and at 480 wide, in light and dark. The
 * same walks as the panel's axe spec, from its first look to a form filled, a job saved and
 * someone added to it, a job's posting, the why and story cards, a question's own card with taps,
 * then the agent's run and the ask on a site fillfree may not use yet. It runs only when asked,
 * with somewhere to put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/panel-gallery.spec.ts
 *
 * or with every other gallery, built first: `GALLERY_DIR=<folder> pnpm gallery`.
 *
 * Each picture is the panel's window as it rests, its name the state and the width, in a folder
 * for the theme; where the view runs on past the window, a second one, ending `-end`, is the
 * window scrolled to the view's end.
 */

const OUT = process.env['GALLERY_DIR'];
const WIDTHS = [320, 480] as const;

test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');

type Scheme = (typeof SCHEMES)[number];

/** What their AI's stand-in reads a question about charts as, and the answer it writes. */
const READ = {
  kind: 'skill-check',
  after: 'which charts you’ve used, and what for',
  taps: ['Radar plotting', 'Tidal modelling', 'Tidewater', 'Kelpscript', 'Seamark', 'Paper charts'],
  more: 'What did you use them for?',
};
const WROTE = {
  parts: ['I’ve worked with Tidewater and radar plotting, for planning the night crossings.'],
} as const;

/**
 * Pictures of the panel as a person sees it now, at each width, the pointer out of the way: the
 * window as it rests and, where the view runs on past it, the window scrolled to the view's end
 * (`-end`). Not the whole page in one picture: that draws the pinned footer partway down, with the
 * view carrying on under it, a place nobody ever sees it.
 */
async function shoot(panel: Page, scheme: Scheme, name: string) {
  const folder = join(OUT ?? '', 'panel', scheme);
  await mkdir(folder, { recursive: true });
  for (const width of WIDTHS) {
    const path = (part: string) => join(folder, `${name}-${String(width)}${part}.png`);
    await panel.setViewportSize({ width, height: 900 });
    await panel.mouse.move(width - 4, 896);
    await settled(panel);
    await panel.screenshot({ path: path(''), animations: 'disabled' });
    const rest = await panel.evaluate(() => scrollY);
    const runsOn = await panel.evaluate(() => {
      const end = document.documentElement.scrollHeight - innerHeight;
      if (scrollY >= end) return false;
      scrollTo({ top: end, behavior: 'instant' });
      return true;
    });
    if (!runsOn) continue;
    await settled(panel);
    await panel.screenshot({ path: path('-end'), animations: 'disabled' });
    await panel.evaluate((top) => {
      scrollTo({ top, behavior: 'instant' });
    }, rest);
    await settled(panel);
  }
}

/** The side panel in `scheme`, motion reduced, with `site` showing beside it. */
async function panelIn(
  context: BrowserContext,
  extensionId: string,
  scheme: Scheme,
  site: StandIn,
): Promise<{ panel: Page; job: Page }> {
  const panel = await context.newPage();
  await panel.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await panel.setViewportSize({ width: 380, height: 900 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await context.newPage();
  await openStandIn(job, site);
  return { panel, job };
}

for (const scheme of SCHEMES) {
  test(`the side panel's gallery from its first look to a form filled, ${scheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await withResume(page, extensionId);
    const alone = await context.newPage();
    await alone.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await alone.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(alone.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    await expect(alone.getByRole('region', { name: 'Finish setting up' })).toBeVisible();
    await shoot(alone, scheme, 'alone');
    // "Finish setting up" put away, the line in its place; then back, for the pictures after.
    await alone.getByRole('button', { name: 'Hide Finish setting up' }).click();
    await expect(alone.getByText('Setup hidden here.')).toBeFocused();
    await shoot(alone, scheme, 'alone-put-away');
    await alone.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => storedSetting(alone, 'setupHiddenInPanel')).toBe(false);
    // With applications on the go, the search under the head card, and new jobs under it; someone
    // with applications has used the panel, so the card is its line (DESIGN 7, "The panel's
    // opening card, once used").
    await withSearch(page);
    await withNewJobs(page);
    await putSetting(page, 'formUsed', true);
    await alone.reload();
    await expect(alone.getByRole('region', { name: 'Your search' })).toBeVisible();
    await shoot(alone, scheme, 'alone-search');
    await alone.close();

    const { panel } = await beside(context, extensionId, {
      before: (opening) => opening.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }),
    });
    await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
    await shoot(panel, scheme, 'ready');

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
    await shoot(panel, scheme, 'card-choices');

    await card(panel).getByRole('button', { name: 'No' }).click();
    await expect(card(panel).getByRole('heading')).toHaveText(WHY);
    await shoot(panel, scheme, 'card-words');

    await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
    await card(panel).getByRole('button', { name: 'Fill it in' }).click();
    await expect(runStatus(panel)).toHaveText('Filled all 7 fields. Check it before you go on.');
    await shoot(panel, scheme, 'filled');

    // The next form, now they've had one filled: their contact details as one row, then shown.
    await panel.close();
    const again = await beside(context, extensionId, {
      before: (opening) => opening.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }),
    });
    await expect(runStatus(again.panel)).toHaveText('Ready to fill 7 of 7 fields.');
    await shoot(again.panel, scheme, 'ready-again');
    await again.panel.getByRole('button', { name: 'Show them' }).click();
    await shoot(again.panel, scheme, 'ready-again-shown');
  });

  test(`the side panel's gallery saving a job and adding someone to it, ${scheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    // Setup begun with a resume, as in the gallery's other states, so "Finish setting up" at the
    // panel's foot is where it is in them, and a search on the go for the panel to show.
    await withResume(page, extensionId);
    // A pilot's profile in use, so the job has a fit to show.
    await withPilot(page);
    await withSearch(page);
    const { panel, job } = await panelIn(context, extensionId, scheme, LINKEDIN);
    const save = panel.getByRole('button', { name: 'Save this job' });
    await expect(save).toBeVisible();
    await shoot(panel, scheme, 'job');

    await save.click();
    await expect(panel.getByText('Saved to your applications.')).toBeFocused();
    await shoot(panel, scheme, 'job-saved');
    await panel.getByRole('button', { name: 'Skip' }).click();
    await expect(
      panel.getByRole('region', { name: 'Harbour Pilot' }).getByText('Fit 69 of 100'),
    ).toBeVisible();
    await shoot(panel, scheme, 'job-in-applications');

    // The next job, now they've used the card once.
    await openStandIn(job, {
      ...LINKEDIN,
      address: 'https://www.linkedin.com/jobs/view/4100000001/',
    });
    await expect(panel.getByRole('region', { name: 'fill it, or save it.' })).toBeVisible();
    await shoot(panel, scheme, 'job-next');

    await openStandIn(job, LINKEDIN_PERSON);
    const add = panel.getByRole('button', { name: 'Add to an application' });
    await expect(add).toBeVisible();
    await shoot(panel, scheme, 'person');

    await add.click();
    const theirs = panel.getByRole('region', { name: 'Ama Mensah' });
    await expect(theirs.getByRole('button', { name: 'Add them' })).toBeVisible();
    await shoot(panel, scheme, 'person-adding');

    await theirs.getByRole('button', { name: 'Add them' }).click();
    await expect(theirs.getByRole('status')).toHaveText(/^Added\. That’s your first contact on/);
    await shoot(panel, scheme, 'person-added');

    // Their page opened again, after another: a contact, known from its address.
    await openStandIn(job, LINKEDIN);
    await expect(panel.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    await openStandIn(job, LINKEDIN_PERSON);
    await expect(theirs.getByText(/^A contact on/)).toBeVisible();
    await shoot(panel, scheme, 'person-known');
  });

  test(`the side panel's gallery beside a job's posting, ${scheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await withPilot(page);
    await answerBoards(context, LEVER_POSTED);
    const { panel } = await panelIn(context, extensionId, scheme, LEVER_POSTING);
    await expect(panel.getByRole('region', { name: 'How you fit this job' })).toBeVisible();
    await shoot(panel, scheme, 'posting');
  });

  test(`the side panel's gallery of the why and story cards, ${scheme}`, async ({
    context,
    page,
    extensionId,
  }) => {
    // No AI, and none in the browser, so each card's next step is the same in every run.
    await context.addInitScript(() => {
      Reflect.deleteProperty(globalThis, 'LanguageModel');
    });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');

    /** The panel beside `site`, filled, at the card for `question`. */
    const atTheCard = async (site: StandIn, question: string) => {
      const { panel } = await panelIn(context, extensionId, scheme, site);
      await panel.getByRole('button', { name: 'Fill it' }).click();
      await expect(runStatus(panel)).toHaveText(/^Filled/u);
      await skipTo(panel, question);
      return { panel, card: cardIn(panel) };
    };

    const why = await atTheCard(GREENHOUSE, WHY);
    await shoot(why.panel, scheme, 'why');
    // As a person answers it: a few of the chips, and a line of their own.
    for (const chip of ['The mission', 'The people', 'Growth']) {
      await why.card.getByRole('button', { name: chip }).click();
    }
    await shoot(why.panel, scheme, 'why-picked');
    await why.card
      .getByRole('textbox', { name: 'In your own words (optional)' })
      .fill(
        'I’ve designed tools for delivery crews and want to work closer to the people who use them',
      );
    await why.card.getByRole('button', { name: 'Write it' }).click();
    await expect(why.card.getByRole('textbox', { name: 'The answer' })).not.toHaveValue('');
    await shoot(why.panel, scheme, 'why-answer');
    await why.panel.close();

    const story = await atTheCard(GREENHOUSE_STORY, LED);
    await shoot(story.panel, scheme, 'story');
    // Its rarer ways, in the menu at the end of its title line.
    await story.card.getByRole('button', { name: 'More for this question' }).click();
    await expect(story.panel.getByRole('menu')).toBeVisible();
    await shoot(story.panel, scheme, 'story-more');
    await story.panel.keyboard.press('Escape');
    await expect(story.panel.getByRole('menu')).toHaveCount(0);
    await story.card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
    await story.card.getByRole('button', { name: 'Parcel' }).click();
    const told = story.card.getByLabel('Tell me what happened, like you’d tell a friend.');
    await expect(told).toBeVisible();
    await shoot(story.panel, scheme, 'story-telling');
    // A step gone back to, with what it was given.
    await story.card.getByRole('button', { name: 'Back' }).click();
    const parcel = story.card.getByRole('button', { name: 'Parcel' });
    await expect(parcel).toHaveAttribute('data-picked');
    await shoot(story.panel, scheme, 'story-back');
    await story.card.getByRole('button', { name: 'Keep it' }).click();
    await expect(told).toBeVisible();
    await told.fill(
      'A week before the holiday rush the driver app’s route screen kept crashing, and the lead who owned it was off sick',
    );
    await story.card.getByRole('button', { name: 'Next' }).click();
    const part = story.card.getByRole('textbox', { name: 'What was your part?' });
    await expect(part).toBeFocused();
    await shoot(story.panel, scheme, 'story-part');
    await part.fill(
      'I ran a short call each morning with the two engineers and redrew the screen to load one stop at a time',
    );
    await story.card.getByRole('button', { name: 'Next' }).click();
    await expect(story.card.getByRole('button', { name: 'Shipped on time' })).toBeVisible();
    await shoot(story.panel, scheme, 'story-ending');
    await story.card.getByRole('button', { name: 'Shipped on time' }).click();
    await expect(story.card.getByRole('textbox', { name: LED })).not.toHaveValue('');
    await shoot(story.panel, scheme, 'story-answer');
  });

  test.describe('with their AI', () => {
    test.use({ grantedSites: [API_SITES.anthropic] });

    test(`the side panel's gallery of a story while their AI works on it, ${scheme}`, async ({
      context,
      page,
      extensionId,
    }) => {
      await withTheirAi(context, page, extensionId);
      const { panel } = await panelIn(context, extensionId, scheme, GREENHOUSE_STORY);
      const { card, answers } = await toldToItsEnd(panel);
      await card.getByRole('button', { name: 'Shipped on time' }).click();
      await expect(card.getByText('Reading your story back…')).toBeVisible();
      await shoot(panel, scheme, 'story-ai-reading');
      answers();
      await expect(card.getByRole('list', { name: 'What I heard' })).toBeVisible();
      await shoot(panel, scheme, 'story-ai-heard');
      await card.getByRole('button', { name: 'These are right' }).click();
      await expect(card.getByText('Writing it from your story…')).toBeVisible();
      await shoot(panel, scheme, 'story-ai-writing');
      answers();
      await expect(card.getByRole('textbox', { name: LED })).toHaveValue(TOLD);
      await shoot(panel, scheme, 'story-ai-written');
    });

    test(`the side panel's gallery of the taps on a question's own card, ${scheme}`, async ({
      context,
      page,
      extensionId,
    }) => {
      await connectAnthropic(page, extensionId);
      await withPilot(page);
      // Their AI's stand-in, which answers each request only once it's told to, or refuses it.
      const waiting: ((ok: boolean) => void)[] = [];
      const answers = async (ok = true) => {
        await expect.poll(() => waiting.length).toBe(1);
        waiting.pop()?.(ok);
      };
      const { panel } = await beside(context, extensionId, {
        path: '/practice-studio/jobs/4100/charts',
        before: async (opened) => {
          await opened.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
          await opened.route('https://api.anthropic.com/**', async (route: Route) => {
            const sent = JSON.stringify(route.request().postDataJSON());
            const value = sent.includes('question_sort') || sent.includes('"taps"') ? READ : WROTE;
            const ok = await new Promise<boolean>((resolve) => waiting.push(resolve));
            await route.fulfill(
              ok
                ? { json: message([{ type: 'text', text: JSON.stringify(value) }]) }
                : {
                    status: 400,
                    json: { type: 'error', error: { type: 'invalid_request_error', message: '' } },
                  },
            );
          });
        },
      });
      await panel.getByRole('button', { name: 'Fill it' }).click();
      const asking = card(panel);
      await expect(asking.getByRole('heading')).toHaveText(CHARTS);
      await expect(asking.getByText('Working out what they’re after…')).toBeVisible();
      await shoot(panel, scheme, 'taps-reading');
      await answers();
      await expect(asking.getByRole('toolbar', { name: 'On your resume' })).toBeVisible();
      await shoot(panel, scheme, 'taps');
      for (const tap of ['Radar plotting', 'Tidewater']) {
        await asking.getByRole('button', { name: tap }).click();
      }
      await asking.getByRole('textbox').fill('planning the night crossings');
      await shoot(panel, scheme, 'taps-tapped');
      const write = asking.getByRole('button', { name: 'Write it' });
      await write.click();
      await expect(asking.getByRole('button', { name: 'Writing it…' })).toBeVisible();
      await shoot(panel, scheme, 'taps-writing');
      await answers(false);
      await expect(asking.getByRole('alert')).toBeVisible();
      await shoot(panel, scheme, 'taps-failed');
      await write.click();
      await answers();
      await expect(asking.getByRole('textbox', { name: CHARTS })).toHaveValue(WROTE.parts[0]);
      await shoot(panel, scheme, 'taps-written');
    });
  });

  test(`the side panel's gallery of the agent's run, ${scheme}`, async ({
    context,
    page,
    extensionId,
    serviceWorker,
    openRouter,
  }) => {
    await setUp(page, extensionId);
    await answerBoards(context, {
      'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
        location: { name: 'Oslo, Norway' },
      },
    });
    // A week under way against a goal, for the finish card's bar; someone that far along has had
    // fillfree fill a form, so "What goes in" folds their details (DESIGN 7).
    await withSearch(page);
    await putSetting(page, 'weeklyGoal', 5);
    await putSetting(page, 'filledBefore', true);
    const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
    await panel.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
    await shoot(panel, scheme, 'agent-before');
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

    await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();
    await expect(runStatus(panel)).toHaveText(
      'Ready to submit. Check it, then submit it yourself.',
    );
    // Once over, the form as the run left it, looked at again, with the way to take it back.
    await expect(panel.getByRole('list', { name: 'The form’s sections' })).toBeVisible();
    await shoot(panel, scheme, 'agent-ready-to-submit');

    // Taken out, the form's view says how that went, ready to fill again: here, as after a fill,
    // with the board's one list that keeps its choice named.
    await panel.getByRole('button', { name: 'Undo the fill' }).click();
    await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await expect(panel.getByText(/^fillfree couldn’t empty this field\./)).toBeVisible();
    await shoot(panel, scheme, 'agent-undone');
  });

  test(`the side panel's gallery of the agent's run stopped for an answer, ${scheme}`, async ({
    context,
    page,
    extensionId,
    serviceWorker,
    openRouter,
  }) => {
    await setUp(page, extensionId);
    const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
    await panel.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
    const { why } = await idsOn(serviceWorker, GREENHOUSE);
    openRouter.agentSteps.push({ action: 'ask_user', ids: [why], question: 'Why this job?' });
    await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();
    // The form's rows as far as the run got, over the question it stopped on.
    await expect(cardIn(panel)).toBeVisible();
    await expect(panel.getByRole('list', { name: 'The form’s sections' })).toBeVisible();
    await shoot(panel, scheme, 'agent-asks');
  });

  test.describe(() => {
    test.use({ browserArgs: PRESSABLE_ICON });

    test(`the side panel's gallery asking to be allowed on a site, ${scheme}`, async ({
      context,
      page,
      extensionId,
    }) => {
      await withResume(page, extensionId);
      await withSearch(page);
      const { panel } = await panelBeside(context, extensionId, EMPLOYER_FORM);
      await panel.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
      // The browser's prompt, answered no in the panel: a test can't reach the prompt itself.
      await panel.evaluate(() => {
        chrome.permissions.request = () => Promise.resolve(false);
      });
      await pressIcon(context, extensionId, EMPLOYER_FORM.address);
      await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
      await shoot(panel, scheme, 'allow');
      await panel.getByRole('button', { name: 'Allow this site' }).click();
      await expect(
        panel.getByRole('heading', { name: 'fillfree isn’t allowed here.' }),
      ).toBeVisible();
      await shoot(panel, scheme, 'allow-refused');
    });
  });
}
