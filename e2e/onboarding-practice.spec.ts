import type { Locator, Page } from '@playwright/test';
import { PRACTICE_POSTING } from '../src/app/onboarding/practice';
import { expect, test, withMotion } from './fixtures';
import { playing } from './motion';
import { bankShelf, giveResume, settled, storedSetting } from './onboarding-steps';

/*
 * Onboarding's practice run (SPEC 4.1, step 7): a made-up employer's application, for the job the
 * person does, written as an ordinary form and marked as practice, with fillfree's side panel
 * beside it, whose "Fill it" runs the real engine. Submitting it goes on to its result.
 */

async function atPractice(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

const QUESTIONS = [
  'First name',
  'Last name',
  'Email',
  'Phone',
  'City',
  'LinkedIn profile',
  'Current company',
  'Current title',
  'Will you now or in the future need visa sponsorship to work in the UK?',
  'What are you looking for in your next role?',
];

test('shows a practice application for the job they do, marked as practice, every question empty', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await atPractice(page, extensionId);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('watch it work.');
  const form = page.getByRole('form', { name: 'Senior Product Designer' });
  await expect(form).toBeVisible();
  // The company over the job, as an employer's form has it; that it's practice is the tag's to say.
  await expect(form.getByText('Practice Studio', { exact: true })).toBeVisible();
  await expect(
    form.getByText('Practice. Nothing is sent anywhere.', { exact: true }),
  ).toBeVisible();
  // The job's posting above the questions, as an employer's form shows it.
  await expect(form.getByText(PRACTICE_POSTING)).toBeVisible();
  // Someone else's page, so not in fillfree's look: its title in the text face, not fillfree's
  // display face, on a sheet with a sheet's corners, not the panel's.
  const looks = await form.evaluate((element) => {
    const heading = element.querySelector('h2');
    return {
      face: heading === null ? '' : getComputedStyle(heading).fontFamily,
      corners: getComputedStyle(element).borderTopLeftRadius,
    };
  });
  expect(looks.face).toMatch(/^"?fillfree text"?/);
  expect(looks.corners).toBe('3px');
  // The side panel beside it, at its right, each level with some of the other.
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  const [formBox, panelBox] = await Promise.all([form.boundingBox(), panel.boundingBox()]);
  if (formBox === null || panelBox === null) throw new Error('Not on screen.');
  expect(panelBox.x).toBeGreaterThanOrEqual(formBox.x + formBox.width);
  expect(panelBox.y).toBeLessThan(formBox.y + formBox.height);
  expect(panelBox.y + panelBox.height).toBeGreaterThan(formBox.y);
  for (const question of QUESTIONS) {
    await expect(form.getByLabel(question, { exact: true })).toHaveValue('');
  }
  await expect(form.getByLabel(QUESTIONS[8] ?? '')).toHaveText(/Select…\s*Yes\s*No/);
});

test('with no resume read, it is an open application', async ({ page, extensionId }) => {
  await atPractice(page, extensionId);
  await expect(page.getByRole('form', { name: 'General application' })).toBeVisible();
});

test('submitting it finishes the step and goes on to its result', async ({ page, extensionId }) => {
  await atPractice(page, extensionId);
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('practice');
});

const panelOf = (page: Page) => page.getByRole('region', { name: 'fillfree’s side panel' });
/** The panel's line on where the run is: its first status, before any card's. */
const statusOf = (panel: Locator) => panel.getByRole('status').first();
const sectionsOf = (panel: Locator) =>
  panel.getByRole('list', { name: 'The form’s sections' }).getByRole('listitem');
const logOf = (panel: Locator) =>
  panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem');

test('“Fill it” fills it from their profile, and says what is left for them', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await atPractice(page, extensionId);
  const panel = panelOf(page);
  // Named as the panel names a real page's job.
  await expect(panel.getByText('On this page · Practice Studio', { exact: true })).toBeVisible();
  await expect(panel.getByText('Senior Product Designer')).toBeVisible();
  await expect(statusOf(panel)).toHaveText('Ready to fill 8 of 10 fields.');
  // The form's sections, as the panel's steps, all still to do: Questions with the two only they
  // can answer, as "8 of 10" leaves them.
  await expect(sectionsOf(panel)).toHaveText([
    'Contact details, to do',
    'Experience, to do',
    'Questions, to do, 2 for you',
  ]);

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  // With a card waiting on them, the steps make way for it, the line above saying where the run
  // is, and the log keeps what it did last in view, the rest a press away.
  await expect(panel.getByRole('list', { name: 'The form’s sections' })).toBeHidden();
  await expect(logOf(panel)).toHaveText([/^Filled your company and job title\s*Show all$/]);
  const form = page.getByRole('form');
  const filled = {
    'First name': 'Alex',
    'Last name': 'Rivera',
    Email: 'alex.rivera@example.com',
    Phone: '+1 555 0100 200',
    City: 'Portland',
    'LinkedIn profile': 'linkedin.com/in/alex-rivera-example',
    'Current company': 'Parcel',
    'Current title': 'Senior Product Designer',
  };
  for (const [question, value] of Object.entries(filled)) {
    await expect(form.getByLabel(question, { exact: true })).toHaveValue(value);
  }
  // Sponsorship has no saved answer here, so it's theirs too, after the one the card asks.
  const [sponsorship = '', nextRole = ''] = QUESTIONS.slice(8);
  await expect(cardOf(panel).getByRole('button', { name: 'Growth' })).toBeFocused();
  await expect(form.getByLabel(sponsorship)).toHaveValue('');
  await expect(form.getByLabel(nextRole)).toHaveValue('');
  await expect(panel.getByRole('button', { name: /^(Fill it|Stop)$/ })).toHaveCount(0);

  // The log tells what it did, a group of fields at a time, each line with its time.
  const all = panel.getByRole('button', { name: 'Show all', exact: true });
  await expect(all).toHaveAttribute('aria-expanded', 'false');
  await all.click();
  await expect(logOf(panel)).toHaveText([
    /^Filled your name \S/,
    /^Filled your email and phone \S/,
    /^Filled your city \S/,
    /^Filled your LinkedIn \S/,
    /^Filled your company and job title\s*Show less$/,
  ]);
  // The button stays where it was, so the keyboard keeps its place.
  const less = panel.getByRole('button', { name: 'Show less' });
  await expect(less).toBeFocused();
  await expect(less).toHaveAttribute('aria-expanded', 'true');
});

test('with nothing to fill it with, the panel sends them to add their resume', async ({
  page,
  extensionId,
}) => {
  await atPractice(page, extensionId);
  const panel = panelOf(page);
  await expect(statusOf(panel)).toHaveText('Nothing to fill this with yet.');
  await panel.getByRole('button', { name: 'Add your resume' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
});

async function withAlexAtPractice(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await atPractice(page, extensionId);
}

// It times the fills and their flashes, so it runs alone, before the rest (`playwright.config.ts`):
// in the full run it failed under the suite's load, and passed every time alone.
test('fields fill one after another, each with the ring and the flash @timed', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  // When each field fills, as the page hears it; and how many fields have fillfree's ring at once.
  await page.evaluate(() => {
    const times: number[] = [];
    const ringed: number[] = [];
    const lit: number[] = [];
    Object.assign(window, { times, ringed, lit });
    document.querySelector('form')?.addEventListener('input', () => {
      times.push(performance.now());
      // How many fields' flashes are still plain to see as this one fills: not yet four-fifths
      // faded.
      requestAnimationFrame(() => {
        lit.push(
          document.getAnimations().filter((animation) => {
            const { progress } = animation.effect?.getComputedTiming() ?? {};
            return (
              animation instanceof CSSAnimation &&
              animation.animationName.includes('_flash_') &&
              animation.playState === 'running' &&
              (progress ?? 1) < 0.8
            );
          }).length,
        );
      });
    });
    new MutationObserver(() => {
      ringed.push(document.querySelectorAll('[data-writing]').length);
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-writing'],
    });
  });
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  // "Stop" is in reach while it fills, and takes focus from the button that went.
  await expect(panel.getByRole('button', { name: 'Stop' })).toBeFocused();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  // About 100 ms apart, the moments' stagger (a build writes it ".1s").
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times);
  expect(times).toHaveLength(8);
  const gaps = times.slice(1).map((at, index) => at - (times[index] ?? 0));
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(90);
  // SPEC 4.1's big moment: fillfree's ring is on the field it's writing, that one alone, so where
  // it's working is never lost, and gone once
  // it's done; each field filled gets a highlighter flash, once; and the panel's steps check off:
  // each section's disc pops in as it's done.
  const ringed = await page.evaluate(() => (window as unknown as { ringed: number[] }).ringed);
  expect(Math.max(...ringed)).toBe(1);
  await expect(page.locator('[data-writing]')).toHaveCount(0);
  expect(await playing(page, '_flash_')).toBe(8);
  // A flash is over in about three fields' time, so three at most are lit at once.
  const lit = await page.evaluate(() => (window as unknown as { lit: number[] }).lit);
  expect(lit).toHaveLength(8);
  expect(Math.max(...lit)).toBeLessThanOrEqual(3);
  expect(await playing(page, '_pop_')).toBe(2);
  await expect(panel.getByRole('button', { name: /^(Fill it|Stop)$/ })).toHaveCount(0);
});

test('Stop stops it before the next field, and “Fill the rest” finishes it', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await withAlexAtPractice(page, extensionId);
  // Time stands still, so the run waits after its first field until the test moves it on. A
  // second ahead, so a slow moment between reading the time and pausing can't put it in the past.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const panel = panelOf(page);
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(form.getByLabel('First name', { exact: true })).toHaveValue('Alex');
  await panel.getByRole('button', { name: 'Stop' }).click();
  await page.clock.runFor(200);
  await expect(statusOf(panel)).toHaveText('Stopped. 1 of 10 is in.');
  await expect(sectionsOf(panel)).toHaveText([
    'Contact details, now',
    'Experience, to do',
    'Questions, to do',
  ]);
  await expect(form.getByLabel('Last name', { exact: true })).toHaveValue('');
  const rest = panel.getByRole('button', { name: 'Fill the rest' });
  await expect(rest).toBeFocused();

  await page.clock.resume();
  await rest.click();
  // The count is the whole form's, both runs together.
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  await expect(form.getByLabel('Current title', { exact: true })).toHaveValue(
    'Senior Product Designer',
  );
});

test('with reduced motion it fills all at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  await expect(page.getByRole('form').getByLabel('City', { exact: true })).toHaveValue('Portland');
  expect(await playing(page, '_flash_|_pop_|_draw_')).toBe(0);
});

test('on a narrow window the panel leaves out its log, so the form below it stays put as it fills', async ({
  page,
  extensionId,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 900, height: 900 });
  await withAlexAtPractice(page, extensionId);
  // Time stands still, so the test looks at the form part way through the run.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const panel = panelOf(page);
  const form = page.getByRole('form');
  /** Where the form starts on the page, wherever it's scrolled to. */
  const formTop = () => form.evaluate((element) => element.getBoundingClientRect().top + scrollY);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const top = await formTop();
  await page.clock.runFor(600);
  await expect(form.getByLabel('Current company', { exact: true })).toHaveValue('Parcel');
  expect(await formTop()).toBe(top);
  await expect(panel.getByRole('list', { name: 'What fillfree did' })).toBeHidden();
  await page.clock.resume();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
});

const cardOf = (panel: Locator) => panel.getByRole('region', { name: 'One for you' });

/** Whether a control is in the window with nothing over its middle, so a press would reach it. */
const inView = (control: Locator) =>
  control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && middle !== null && element.contains(middle);
  });

test('the form is under the title, and the panel at its right, as the browser has the real one', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withAlexAtPractice(page, extensionId);
  await settled(page);
  const title = page.getByRole('heading', { level: 1 });
  const [panel, form, words] = await Promise.all([
    panelOf(page).boundingBox(),
    page.getByRole('form').boundingBox(),
    title.boundingBox(),
  ]);
  if (panel === null || form === null || words === null) throw new Error('Not on screen.');
  expect(Math.round(form.x)).toBe(Math.round(words.x));
  expect(form.y).toBeGreaterThanOrEqual(words.y + words.height);
  expect(panel.x).toBeGreaterThan(form.x + form.width);
  expect(Math.round(panel.y)).toBe(Math.round(words.y));
  // As tall as what's in it, and no taller: 16 pixels under its last line ("Fill it").
  const fill = await panelOf(page).getByRole('button', { name: 'Fill it' }).boundingBox();
  const spare = panel.y + panel.height - (fill?.y ?? 0) - (fill?.height ?? 0);
  expect(spare).toBeGreaterThanOrEqual(16);
  expect(spare).toBeLessThanOrEqual(18);
});

test('with its card waiting, the panel shows the whole card and the log’s latest line, at the reference’s size', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card).toBeVisible();
  await settled(page);
  const bottom = await panel.evaluate((element) => element.getBoundingClientRect().bottom);
  // Every chip, the line's box and the card's buttons, none of them under another or past the
  // panel's foot, and what fillfree did last, under the card.
  for (const control of [
    card.getByRole('button', { name: 'Flexibility' }),
    card.getByRole('textbox'),
    card.getByRole('button', { name: 'Write it' }),
    panel.getByRole('button', { name: 'Show all', exact: true }),
  ]) {
    expect(await inView(control)).toBe(true);
    expect(
      await control.evaluate((element) => element.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(bottom);
  }
  await expect(logOf(panel)).toHaveText([/^Filled your company and job title/]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`as the card starts asking, the field it asks about comes into view whole, in the card’s yellow, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ colorScheme: theme });
    await withAlexAtPractice(page, extensionId);
    await settled(page);
    const panel = panelOf(page);
    const asked = page.getByRole('form').getByLabel('What are you looking for in your next role?');
    // The form is longer than the window: the question the card will ask starts past the fold.
    expect(await uncut(asked)).toBe(false);

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(cardOf(panel).getByRole('button', { name: 'Write it' })).toBeVisible();
    await settled(page);
    // The page has scrolled to it, with its label, and room under it, and the card that asks it has
    // come with it, down to its buttons.
    expect(await uncut(asked)).toBe(true);
    expect(
      await uncut(page.getByRole('form').getByText('What are you looking for in your next role?')),
    ).toBe(true);
    const field = await edgesOf(asked);
    expect((await page.evaluate(() => innerHeight)) - field.bottom).toBeGreaterThanOrEqual(24);
    await expectCardWhole(panel, 'Write it');

    // Its mark is the highlighter's, as the card is, not the cobalt that says fillfree is writing.
    const mark = await asked.evaluate((control) => {
      const slot = control.parentElement;
      const tag = slot?.querySelector('span');
      if (!slot || !tag) throw new Error('The field has no mark.');
      const probe = document.createElement('i');
      probe.style.color = 'var(--highlighter)';
      document.body.append(probe);
      const highlighter = getComputedStyle(probe).color;
      probe.remove();
      return {
        band: getComputedStyle(slot, '::before').borderTopColor === highlighter,
        tag: getComputedStyle(tag).backgroundColor === highlighter,
        words: tag.textContent,
      };
    });
    expect(mark).toEqual({ band: true, tag: true, words: 'One for you' });
  });
}

test('when the card goes, the steps come back and nothing in the log rises in again', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card).toBeVisible();
  await settled(page);
  await card.getByRole('button', { name: 'I’ll type it myself' }).click();
  await expect(card).toHaveCount(0);
  // What's left the practice form doesn't mark as needed, so no section is the next one.
  await expect(sectionsOf(panel)).toHaveText([
    'Contact details, done',
    'Experience, done',
    'Questions, to do',
  ]);
  await expect(logOf(panel)).toHaveCount(5);
  // Each line rose in once, as it arrived; none rises again as the log unfolds.
  const rising = await panel
    .getByRole('list', { name: 'What fillfree did' })
    .evaluate(
      (log) =>
        log
          .getAnimations({ subtree: true })
          .filter((animation) => animation.playState === 'running').length,
    );
  expect(rising).toBe(0);
});

/**
 * Whether nothing cuts a part: the middle of each of its edges, a pixel in, is its own to press.
 * (Its corners aren't, on a pill.) `butRight` leaves out the edge something of its own stands
 * in, as the microphone does in the end of the card's box.
 */
const uncut = (part: Locator, { butRight = false } = {}) =>
  part.evaluate((element, skipRight) => {
    const box = element.getBoundingClientRect();
    const across = box.left + box.width / 2;
    const down = box.top + box.height / 2;
    const edges = [
      [across, box.top + 1],
      [across, box.bottom - 1],
      [box.left + 1, down],
      ...(skipRight ? [] : [[box.right - 1, down] as const]),
    ] as const;
    return edges.every(([x, y]) => {
      const at = document.elementFromPoint(x, y);
      return at !== null && element.contains(at);
    });
  }, butRight);

const edgesOf = (part: Locator) =>
  part.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return { top, bottom };
  });

/**
 * The card is whole inside the panel: its question at its top and its `action` at its foot, both
 * to hand, and under it, clear of it, the line on what fillfree did last.
 */
async function expectCardWhole(panel: Locator, action: string) {
  const card = cardOf(panel);
  const [around, outline, log] = await Promise.all([
    edgesOf(panel),
    edgesOf(card),
    edgesOf(panel.getByRole('list', { name: 'What fillfree did' })),
  ]);
  expect(outline.top).toBeGreaterThanOrEqual(around.top);
  expect(outline.bottom).toBeLessThanOrEqual(log.top);
  expect(log.bottom).toBeLessThanOrEqual(around.bottom);
  expect(await uncut(card.getByText('What are you looking for in your next role?'))).toBe(true);
  expect(await uncut(card.getByRole('button', { name: action }))).toBe(true);
  expect(await uncut(panel.getByRole('button', { name: 'Show all', exact: true }))).toBe(true);
  // And nothing in the panel scrolls on its own: what's in it is all there, or the page brings it.
  const scrolling = await panel.evaluate((element) =>
    [element, ...element.querySelectorAll<HTMLElement>('*:not(textarea)')]
      .filter((part) => part.scrollHeight > part.clientHeight + 1)
      .filter((part) => ['auto', 'scroll'].includes(getComputedStyle(part).overflowY))
      .map((part) => part.getAttribute('class')),
  );
  expect(scrolling).toEqual([]);
}

test('at the reference’s size the card is whole at every step, nothing in it scrolling: its chips, what a mission is about, its draft', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card.getByRole('button', { name: 'Write it' })).toBeVisible();
  await settled(page);
  await expectCardWhole(panel, 'Write it');

  // A mission tapped changes nothing else: its question isn't asked under the chips, where it
  // would make the card taller than its panel, and the chips would scroll the taps and the line
  // out of sight.
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'A mission I believe in' }).click();
  await expect(card.getByText('Which mission?')).toHaveCount(0);
  for (const name of ['Growth', 'A mission I believe in', 'Flexibility']) {
    expect(await uncut(card.getByRole('button', { name }))).toBe(true);
  }
  expect(await uncut(card.getByRole('textbox'), { butRight: true })).toBe(true);

  // "Write it" asks it, as the card's next step, alone: all six answers to hand, the page still.
  const before = await page.evaluate(() => scrollY);
  await card.getByRole('button', { name: 'Write it' }).click();
  const areas = card.getByRole('radiogroup', { name: 'Which mission?' }).getByRole('radio');
  await expect(areas).toHaveCount(6);
  await settled(page);
  expect(await uncut(card.getByText('Which mission?'))).toBe(true);
  for (const area of await areas.all()) expect(await uncut(area)).toBe(true);
  expect(await uncut(card.getByRole('button', { name: 'Back' }))).toBe(true);
  await expectCardWhole(panel, 'Write it');
  expect(await page.evaluate(() => scrollY)).toBe(before);

  await areas.filter({ hasText: 'Small businesses' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByLabel('The answer')).toHaveValue(
    'I’m looking for room to grow. I want to work on small businesses, a mission I believe in.',
  );
  await expectCardWhole(panel, 'Use this');
  expect(await uncut(card.getByRole('button', { name: 'Change my taps' }))).toBe(true);
});

for (const theme of ['light', 'dark'] as const) {
  test(`with a saved answer the last thing it did, the log’s line is one line and the card fits whole, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    // "Answer once", answered: sponsorship is then filled from what they saved, last of all.
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
    const question = (name: string) => page.getByRole('heading', { level: 2, name });
    await expect(question('Where can you already work?')).toBeVisible();
    await page
      .getByRole('radiogroup', { name: 'United States' })
      .getByText('No sponsorship needed')
      .click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(question('And everywhere else?')).toBeFocused();
    await page.keyboard.press('1');
    await expect(question('Would you move for a job?')).toBeFocused();
    await atPractice(page, extensionId);
    const panel = panelOf(page);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    const card = cardOf(panel);
    await expect(card.getByRole('button', { name: 'Write it' })).toBeVisible();
    await settled(page);

    // The line, whole, on one line, with room to spare: at "… answer on sponsorship" it had
    // under a pixel in light, and in dark, where the panel's edge takes two, it broke in two.
    const line = logOf(panel).last();
    const fit = await line.evaluate((entry) => {
      const text = entry.children[1];
      if (!text) throw new Error('The entry has no words.');
      const words = document.createRange();
      words.selectNodeContents(text);
      return {
        lines: words.getClientRects().length,
        spare: text.getBoundingClientRect().width - words.getBoundingClientRect().width,
      };
    });
    expect(fit.lines).toBe(1);
    expect(fit.spare).toBeGreaterThan(8);
    await expect(line).toContainText('Used your saved sponsorship answer');
    // All of the card shows at rest.
    await expectCardWhole(panel, 'Write it');
    expect(await uncut(card.getByRole('textbox'), { butRight: true })).toBe(true);
  });
}

test('in a shorter window the card keeps its height, and the page brings it into view down to the log’s line', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card.getByRole('button', { name: 'Write it' })).toBeVisible();
  await settled(page);
  await expectCardWhole(panel, 'Write it');
  for (const name of ['Growth', 'Flexibility']) {
    expect(await uncut(card.getByRole('button', { name }))).toBe(true);
  }
  expect(await uncut(card.getByRole('textbox'), { butRight: true })).toBe(true);

  // What a mission is about is the card's next step, from its question down, all of it there too.
  await card.getByRole('button', { name: 'A mission I believe in' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByText('Which mission?')).toBeVisible();
  await settled(page);
  expect(await uncut(card.getByText('Which mission?'))).toBe(true);
  expect(await uncut(card.getByRole('radio', { name: 'Health' }))).toBe(true);
  await expectCardWhole(panel, 'Write it');

  // The draft has its four lines.
  await card.getByRole('button', { name: 'Write it' }).click();
  const draft = card.getByLabel('The answer');
  await expect(draft).toBeVisible();
  await settled(page);
  await expectCardWhole(panel, 'Use this');
  expect(await uncut(card.getByRole('button', { name: 'Change my taps' }))).toBe(true);
  const lines = await draft.evaluate((box) => {
    const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(box);
    const room = box.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
    return room / parseFloat(lineHeight);
  });
  expect(lines).toBeCloseTo(4, 0);
});

/** How much of fillfree's ring shows round a control: 1 drawn in full, 0 none. */
const ringOf = (control: Locator) =>
  control.evaluate((element) => {
    const slot = element.parentElement;
    if (slot === null) return 0;
    const ring = getComputedStyle(slot, '::before');
    return ring.content === 'none' ? 0 : Number(ring.opacity);
  });

test('“I’ll type it myself” puts the card away, and them in the form’s field', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'I’ll type it myself' }).click();
  await expect(card).toHaveCount(0);
  const field = page.getByRole('form').getByLabel('What are you looking for in your next role?');
  await expect(field).toBeFocused();
  // It's still theirs to answer.
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  // Typed and taken out again, the card stays away for this visit: they chose to type it.
  await field.fill('Work on tools people use every day.');
  await field.fill('');
  await expect(card).toHaveCount(0);
});

test('“Undo the fill” takes out what fillfree put in, keeps what they changed, and starts again', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  const form = page.getByRole('form');
  const field = (label: string) => form.getByLabel(label, { exact: true });
  const sponsorship = 'Will you now or in the future need visa sponsorship to work in the UK?';
  const undo = panel.getByRole('button', { name: 'Undo the fill' });
  await expect(undo).toHaveCount(0);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  // They change one of fillfree's answers, and give one of their own.
  await field('City').fill('Harbourtown');
  await field(sponsorship).selectOption('No');

  await undo.click();
  for (const label of [
    'First name',
    'Last name',
    'Email',
    'Phone',
    'LinkedIn profile',
    'Current company',
    'Current title',
  ]) {
    await expect(field(label)).toHaveValue('');
  }
  await expect(field('City')).toHaveValue('Harbourtown');
  await expect(field(sponsorship)).toHaveValue('No');
  // The run is ready again, for what's left to fill, with "Fill it" in reach and nothing of the
  // last run's log or card left over.
  await expect(statusOf(panel)).toHaveText('Ready to fill 7 of 10 fields.');
  await expect(panel.getByRole('button', { name: 'Fill it' })).toBeFocused();
  await expect(undo).toHaveCount(0);
  await expect(panel.getByRole('list', { name: 'What fillfree did' })).toHaveCount(0);
  await expect(cardOf(panel)).toHaveCount(0);

  // And it runs again.
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(field('First name')).toHaveValue('Alex');
  await expect(field('City')).toHaveValue('Harbourtown');
  await expect(undo).toBeVisible();
});

test('the draft’s two buttons sit side by side at one height', async ({ page, extensionId }) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByRole('button', { name: 'Use this' })).toBeVisible();
  // Measured once the draft has risen in: the two are read one after the other.
  await settled(page);
  const use = await card.getByRole('button', { name: 'Use this' }).boundingBox();
  const change = await card.getByRole('button', { name: 'Change my taps' }).boundingBox();
  if (use === null || change === null) throw new Error('The draft’s buttons aren’t drawn.');
  expect(change.height).toBe(use.height);
  expect(change.y).toBe(use.y);
  expect(change.x).toBeGreaterThan(use.x + use.width);
});

test('the question the card asks is ringed in the form while it asks, and only then', async ({
  page,
  extensionId,
}) => {
  // With reduced motion the fill's own rings don't flash, so only one held there shows.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withAlexAtPractice(page, extensionId);
  const form = page.getByRole('form');
  const asked = form.getByLabel('What are you looking for in your next role?');
  expect(await ringOf(asked)).toBe(0);

  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card).toBeVisible();
  expect(await ringOf(asked)).toBe(1);
  // Not the rest: a field fillfree filled, nor one left for them that the card doesn't ask.
  expect(await ringOf(form.getByLabel('City', { exact: true }))).toBe(0);
  expect(
    await ringOf(
      form.getByLabel('Will you now or in the future need visa sponsorship to work in the UK?'),
    ),
  ).toBe(0);

  // Answered, its ring goes.
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(asked).not.toHaveValue('');
  expect(await ringOf(asked)).toBe(0);
});

test('what they want next is answered with taps and a line, a draft they can change, and in it goes', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
  const card = cardOf(panel);
  await expect(card.getByText('What are you looking for in your next role?')).toBeVisible();

  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'A strong team' }).click();
  await expect(card.getByRole('button', { name: 'Growth' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await card.getByLabel('In your own words (optional)').fill('somewhere I can mentor new hires');
  await card.getByRole('button', { name: 'Write it' }).click();
  const draft = card.getByLabel('The answer');
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue(
    'I’m looking for room to grow and a strong team. Somewhere I can mentor new hires.',
  );

  // Back to the taps, as they were, and on again.
  await card.getByRole('button', { name: 'Change my taps' }).click();
  await expect(card.getByRole('button', { name: 'Growth' })).toBeFocused();
  await expect(card.getByRole('button', { name: 'A strong team' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await card.getByRole('button', { name: 'Write it' }).click();
  await draft.fill('Room to grow, a strong team, and new hires to mentor.');
  await card.getByRole('button', { name: 'Use this' }).click();

  await expect(form.getByLabel(QUESTIONS[9] ?? '')).toHaveValue(
    'Room to grow, a strong team, and new hires to mentor.',
  );
  // Saved as what they want next, and the card stays to say so.
  await expect(cardOf(panel).getByRole('status')).toHaveText(
    'Saved. fillfree will use this when a form asks what you want.',
  );
  expect(await bankShelf(page, 'why')).toEqual([
    expect.objectContaining({
      jobId: null,
      label: 'What I want next',
      words: 'Room to grow, a strong team, and new hires to mentor.',
      taps: ['growth', 'team'],
      source: 'edited-draft',
      profileId: expect.any(String),
    }),
  ]);
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 1 left for you.');
  // On to what's left: sponsorship, which has no saved answer here.
  const sponsorship = form.getByLabel(QUESTIONS[8] ?? '');
  await expect(sponsorship).toBeFocused();
  await sponsorship.selectOption('No');
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. Check it before you go on.');
});

test('the why card says what it needs when nothing is tapped or written', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByRole('alert')).toHaveText('Tap one, or write a line.');
  await card.getByRole('button', { name: 'Remote work' }).click();
  await expect(card.getByRole('alert')).toHaveCount(0);
});

/** What's marked theirs on the form, by its tag, and what it marks. */
const turnOf = (page: Page) =>
  page.getByRole('form').evaluate((form) =>
    [...form.querySelectorAll<HTMLElement>('[data-turn], [data-asked]')].map((slot) => {
      const control = slot.querySelector<HTMLElement>('input, select, textarea, button');
      const label = control?.id ? form.querySelector(`[for="${control.id}"]`) : control;
      return [slot.querySelector('span')?.textContent, label?.textContent];
    }),
  );

test('once the card has its answer, what’s next is marked as on a real form: the field left, and then the form’s own button', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await withAlexAtPractice(page, extensionId);
  const [sponsorship = '', nextRole = ''] = QUESTIONS.slice(8);
  const form = page.getByRole('form');
  const send = form.getByRole('button', { name: 'Submit application' });
  expect(await turnOf(page)).toEqual([]);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Growth' }).click();
  // One thing is theirs at a time: the card's question, while it asks.
  expect(await turnOf(page)).toEqual([['One for you', nextRole]]);
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', sponsorship]]);

  await form.getByLabel(sponsorship).selectOption('No');
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', 'Submit application']]);
  await settled(page);
  expect(await inView(send)).toBe(true);
  // It's theirs to press: fillfree doesn't.
  await expect(page).toHaveURL(/#\/practice$/);

  // Taken out of the form again, that field is next again.
  await form.getByLabel(sponsorship).selectOption('');
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', sponsorship]]);
  // And with the fill undone, nothing is.
  await panel.getByRole('button', { name: 'Undo the fill' }).click();
  await expect.poll(() => turnOf(page)).toEqual([]);
});

test('the mark waits while they type, and goes on to the button once they pause or leave the field', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  await page.clock.install();
  const [sponsorship = '', nextRole = ''] = QUESTIONS.slice(8);
  const form = page.getByRole('form');
  await form.getByLabel(sponsorship).selectOption('No');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await cardOf(panel).getByRole('button', { name: 'I’ll type it myself' }).click();
  const field = form.getByLabel(nextRole);
  await expect(field).toBeFocused();
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', nextRole]]);

  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await field.pressSequentially('Tools people');
  await page.clock.runFor(600);
  await field.pressSequentially(' use');
  await page.clock.runFor(900);
  expect(await turnOf(page)).toEqual([['Your turn', nextRole]]);
  await page.clock.runFor(200);
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', 'Submit application']]);
  await expect(field).toBeFocused();

  // Cleared, it's next again once they pause; written and left, the button is, at once.
  await field.press('ControlOrMeta+a');
  await field.press('Backspace');
  await page.clock.runFor(1_100);
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', nextRole]]);
  await field.pressSequentially('Tools');
  await field.press('Shift+Tab');
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', 'Submit application']]);
});

test('what’s next stays where it is when it’s in view already', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await withAlexAtPractice(page, extensionId);
  const [sponsorship = '', nextRole = ''] = QUESTIONS.slice(8);
  const form = page.getByRole('form');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await cardOf(panel).getByRole('button', { name: 'I’ll type it myself' }).click();
  await form.getByLabel(nextRole).fill('Tools');
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', sponsorship]]);
  // The form's button is near the window's foot, with more of the page under it.
  const at = await form.getByRole('button', { name: 'Submit application' }).evaluate((button) => {
    scrollBy(0, button.getBoundingClientRect().bottom - innerHeight + 30);
    return { top: scrollY, left: document.documentElement.scrollHeight - innerHeight - scrollY };
  });
  expect(at.left).toBeGreaterThan(8);
  await form.getByLabel(sponsorship).selectOption('No');
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', 'Submit application']]);
  await settled(page);
  expect(await page.evaluate(() => scrollY)).toBe(at.top);
});

test('while the card’s answer goes in, its field isn’t marked as theirs to do', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const [sponsorship = '', nextRole = ''] = QUESTIONS.slice(8);
  const form = page.getByRole('form');
  await form.getByLabel(sponsorship).selectOption('No');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  // Every control the mark is on from here, in turn.
  const marked = await form.evaluateHandle((shown) => {
    const seen = new Set<string>();
    new MutationObserver(() => {
      const control = shown.querySelector('[data-turn] :is(input, select, textarea, button)');
      if (control !== null) seen.add(control.id);
    }).observe(shown, { subtree: true, childList: true, attributeFilter: ['data-turn'] });
    return seen;
  });
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect.poll(() => turnOf(page)).toEqual([['Your turn', 'Submit application']]);
  const field = await form.getByLabel(nextRole).getAttribute('id');
  expect(field).toBeTruthy();
  const seen = await marked.evaluate((ids) => [...ids]);
  expect(seen).toHaveLength(1);
  expect(seen).not.toContain(field);
});

test('a press on the form’s button as soon as they’ve typed isn’t lost to the page moving', async ({
  page,
  extensionId,
}) => {
  // The button is at the window's foot, in view but for its last few pixels.
  await page.setViewportSize({ width: 1280, height: 720 });
  await withAlexAtPractice(page, extensionId);
  const form = page.getByRole('form');
  await form.getByLabel(QUESTIONS[8] ?? '').selectOption('No');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await cardOf(panel).getByRole('button', { name: 'I’ll type it myself' }).click();
  await form.getByLabel(QUESTIONS[9] ?? '').pressSequentially('Tools');
  const send = form.getByRole('button', { name: 'Submit application' });
  await send.evaluate((button) => {
    scrollBy(0, button.getBoundingClientRect().bottom - innerHeight - 8);
  });
  const box = await send.boundingBox();
  if (box === null) throw new Error('Not on screen.');
  expect(box.y + box.height).toBeGreaterThan(720);
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await settled(page);
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/practice-done$/);
});

test('as “Fill it” starts in a short window, the page goes to the form, and the panel stays beside it', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await withAlexAtPractice(page, extensionId);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const form = page.getByRole('form');
  const title = form.getByLabel('Current title', { exact: true });
  expect(await inView(title)).toBe(false);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  // Before the first is filled, all it fills is in view, with the way to stop it.
  await expect.poll(() => inView(title)).toBe(true);
  expect(await inView(form.getByLabel('First name', { exact: true }))).toBe(true);
  expect(await inView(panel.getByRole('button', { name: 'Stop' }))).toBe(true);
});

test('in one column “Fill it” leaves the page where it is, with the way to stop it in view', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.setViewportSize({ width: 900, height: 900 });
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  const moves = await page.evaluateHandle(() => {
    const count = { of: 0 };
    addEventListener('scroll', () => (count.of += 1));
    return count;
  });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const stop = panel.getByRole('button', { name: 'Stop' });
  await expect(panel.getByText(/^Filling 3 of 10/)).toBeVisible();
  expect(await inView(stop)).toBe(true);
  expect(await moves.evaluate(({ of }) => of)).toBe(0);
  await stop.click();
});

test('in one column the card that asks comes into view, and then the form’s button', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await withAlexAtPractice(page, extensionId);
  const form = page.getByRole('form');
  await form.getByLabel(QUESTIONS[8] ?? '').selectOption('No');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await expect(card).toBeVisible();
  await settled(page);
  expect(await inView(card.getByText('What are you looking for in your next role?'))).toBe(true);
  expect(await inView(card.getByRole('button', { name: 'Write it' }))).toBe(true);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect
    .poll(() => inView(form.getByRole('button', { name: 'Submit application' })))
    .toBe(true);
});

test('the why card arrives with focus, and leaves it where they’re typing', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const form = page.getByRole('form');
  await form.getByLabel(QUESTIONS[8] ?? '').selectOption('No');
  /** Where the form starts on the page, wherever it's scrolled to. */
  const formTop = () => form.evaluate((element) => element.getBoundingClientRect().top + scrollY);
  const top = await formTop();
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 1 left for you.');
  await expect(cardOf(panel).getByRole('button', { name: 'Growth' })).toBeFocused();
  // The panel grows long with the card beside the form, and the form stays where it was.
  expect(await formTop()).toBe(top);

  // Answered in the form instead, then cleared to write again: the card comes back, and focus
  // stays where they're typing.
  const nextRole = form.getByLabel(QUESTIONS[9] ?? '');
  await nextRole.fill('Something steady.');
  await expect(cardOf(panel)).toHaveCount(0);
  await nextRole.fill('');
  await expect(cardOf(panel)).toBeVisible();
  await expect(nextRole).toBeFocused();
});

test('the steps make way while the why card asks, and the line says the run is whole once its answer is in', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const form = page.getByRole('form');
  await form.getByLabel(QUESTIONS[8] ?? '').selectOption('No');
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  // While the card is there the steps make way for it, and no bar stands in for them: the line
  // says the count (DESIGN 7, "The form's steps carry its progress").
  const steps = panel.getByRole('list', { name: 'The form’s sections' });
  await expect(cardOf(panel)).toBeVisible();
  await expect(steps).toBeHidden();
  await expect(panel.locator('[aria-hidden="true"] > span[data-state]')).toHaveCount(0);

  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  // The card stays to say the answer was saved, but asks nothing now: the run is whole.
  await expect(card.getByRole('status')).toHaveText(
    'Saved. fillfree will use this when a form asks what you want.',
  );
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. Check it before you go on.');
  // The finish, as the real panel's: the brand's card, its line with the word on the highlighter,
  // and the stamp in its corner.
  const finish = statusOf(panel).locator('xpath=ancestor::*[@data-finish]');
  await expect(finish).toHaveAttribute('data-surface', 'brand');
  await expect(finish.locator('p[aria-hidden="true"]')).toHaveText('8 of 10 filled.');
  await expect(finish.locator(':scope > [aria-hidden="true"]').first()).toBeVisible();
});

test('an answer taken out of the form brings the why card back to ask again', async ({
  page,
  extensionId,
}) => {
  await withAlexAtPractice(page, extensionId);
  const panel = panelOf(page);
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = cardOf(panel);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Saved. fillfree will use this when a form asks what you want.',
  );
  await form.getByLabel(QUESTIONS[9] ?? '').fill('');
  await expect(card.getByRole('button', { name: 'Growth' })).toBeVisible();
  await expect(statusOf(panel)).toHaveText('Filled 8 of 10 fields. 2 left for you.');
});
