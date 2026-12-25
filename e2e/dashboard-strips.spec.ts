import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { aMonthOn, CALENDARS, fillDashboard, openPage, QUIET, STORY } from './dashboard-content';
import { expect, test } from './fixtures';
import { putRecord } from './storage';
import { around, live, moment, type Strip } from './strips';

/*
 * Strips of what moves on the dashboard's pages (SPEC 5, "Every screen and key state ... is
 * screenshotted"), each press shot before, at fixed times after, and settled, light, at 1440 by
 * 900, with the motion on. It runs only when asked, with somewhere to put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/dashboard-strips.spec.ts
 *
 * Each strip is a folder under "strips/dashboard", its frames named in order (e2e/strips.ts).
 * The report, a form and its button, has none.
 */

const OUT = process.env['GALLERY_DIR'];
const DAY = 86_400_000;

test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');
test.use({ grantedSites: [`${CALENDARS}/*`] });

const EMPLOYERS = [
  'Alder Freight',
  'Beacon Tiles',
  'Copperfield Post',
  'Driftwood Audio',
  'Elmbridge Rail',
  'Fernhill Labs',
  'Gullwing Tools',
  'Hazel & Pike',
  'Inkwell Maps',
  'Juniper Kilns',
  'Kestrel Cargo',
  'Larkspur Health',
  'Millrace Energy',
  'Northgate Looms',
  'Oakum Boats',
  'Pebble Street',
].map((company) => ({
  board: 'greenhouse',
  name: company.toLowerCase().replace(/\W+/gu, ''),
  company,
}));

/** The times an entrance or a glide is shot at, and those of a quick fade. */
const GLIDE = [0, 80, 160, 320] as const;
const QUICK = [0, 40, 80, 160] as const;
/** A ticked step: its time in its row, then the rows closing up (DESIGN 7, "Next steps"). */
const TICK = [0, 320, 560, 640, 720, 800, 900] as const;

/** A line written in on the highlighter, its marks wiping off after (DESIGN 5.4). */
const WRITTEN = [80, 320, 640, 960, 1280, 1600] as const;

/** A strip on this page, of the whole window unless cut to part of it. */
const strip = (page: Page, name: string, clip?: Strip['clip']): Strip => ({
  page,
  folder: join(OUT ?? '', 'strips', 'dashboard'),
  name,
  clip,
});

/** The window as the strips are shot: light, 1440 by 900, the motion on. */
async function setUp(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  page.setDefaultTimeout(10_000);
}

test('strips of an application: its next steps, and moved from its head', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
  await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
  const steps = page.getByRole('region', { name: 'Next steps' });
  const clip = await around(steps, 16, 560);
  const field = page.getByRole('textbox', { name: 'Add a next step' });

  await field.fill('Send the portfolio link');
  await moment(strip(page, 'application-step-add', clip), () => field.press('Enter'), GLIDE);
  const added = page.getByText('Send the portfolio link', { exact: true });
  await expect(added).toBeVisible();
  await live(strip(page, 'application-step-tick', clip), () => added.click(), TICK);

  await field.fill('Call the harbour master back');
  await field.press('Enter');
  await page.getByRole('button', { name: 'More: Call the harbour master back' }).click();
  await moment(
    strip(page, 'application-step-edit', clip),
    () => page.getByRole('menuitem', { name: 'Edit' }).click(),
    GLIDE,
  );
  await page.getByRole('textbox', { name: 'Next step', exact: true }).fill('Call them on Monday');
  await moment(
    strip(page, 'application-step-save', clip),
    () => page.getByRole('button', { name: 'Save' }).click(),
    GLIDE,
  );

  await page.getByRole('button', { name: 'Move: Fleet Planner' }).click();
  await moment(
    strip(page, 'application-move'),
    () => page.getByRole('menuitem', { name: 'Offer' }).click(),
    GLIDE,
  );
});

test('strips of the board: a card moved each way, and one added', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await openPage(page, extensionId, 'applications', true);
  const move = (to: string) => async () => {
    await page.getByRole('link', { name: 'Fleet Planner', exact: true }).hover();
    await page.getByRole('button', { name: 'Move: Fleet Planner' }).click();
    await page.getByRole('menuitem', { name: to }).click();
  };
  await moment(strip(page, 'applications-move-right'), move('Offer'), GLIDE);
  await moment(strip(page, 'applications-move-left'), move('Interviewing'), GLIDE);

  const add = page.getByRole('button', { name: 'Add an application' });
  await moment(strip(page, 'applications-add-open'), () => add.click(), GLIDE);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Job title' }).fill('Pilot Boat Crew');
  await dialog.getByRole('textbox', { name: 'Company (optional)' }).fill('Saltmarsh Pilots');
  await moment(
    strip(page, 'applications-add-save'),
    () => dialog.getByRole('button', { name: 'Add application' }).click(),
    GLIDE,
  );
  await expect(page.getByText('Pilot Boat Crew', { exact: true }).first()).toBeVisible();
});

test('strips of what’s ended: a card rejected, then its well opened and put away', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await aMonthOn(page);
  await openPage(page, extensionId, 'applications', true);
  await page.getByRole('link', { name: 'Berth Planner', exact: true }).hover();
  await page.getByRole('button', { name: 'Move: Berth Planner' }).click();
  await moment(
    strip(page, 'applications-reject'),
    () => page.getByRole('menuitem', { name: 'Rejected' }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'applications-ended-show'),
    () => page.getByRole('button', { name: /^Show Rejected/u }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'applications-ended-hide'),
    () => page.getByRole('button', { name: 'Hide Rejected' }).click(),
    GLIDE,
  );
});

test('strips of an application gone quiet: a note to someone opened, then it’s moved to Rejected', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await aMonthOn(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/${QUIET.id}`);
  await expect(page.getByRole('article', { name: QUIET.title })).toBeVisible();
  await moment(
    strip(page, 'application-quiet-write'),
    () => page.getByRole('button', { name: 'Write to Kofi Boateng' }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'application-quiet-cancel'),
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'application-quiet-reject'),
    () => page.getByRole('button', { name: 'Move to Rejected' }).click(),
    GLIDE,
  );
});

/** An application with next steps due, as the Applications page lists them. */
const due = (
  id: string,
  title: string,
  stage: string,
  steps: readonly (readonly [words: string, ahead: number])[],
) => ({
  id,
  createdAt: Date.now() - 9 * DAY,
  updatedAt: Date.now() - 9 * DAY,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title,
  stage,
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: steps.map(([words, ahead], index) => ({
    id: `${id}-step-${String(index)}`,
    words,
    at: Date.now() - DAY,
    due: new Date(Date.now() + ahead * DAY).toISOString().slice(0, 10),
  })),
  contacts: [],
});

test('strips of the next steps due: one ticked, then all shown', async ({ page, extensionId }) => {
  test.setTimeout(120_000);
  await setUp(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  for (const record of [
    due('record-1', 'Harbour Pilot', 'applied', [
      ['Call the harbour master back', 1],
      ['Send the signed crew form', 3],
      ['Book the sea trial', 6],
    ]),
    due('record-2', 'Deck Officer', 'interviewing', [
      ['Bring the watch certificate', 2],
      ['Ask about the rota', 4],
      ['Write to Esi Owusu', 5],
    ]),
    due('record-3', 'Port Agent', 'saved', [
      ['Post the berth plan', 7],
      ['Check the tide tables', 8],
    ]),
  ]) {
    await putRecord(page, 'fillfree', 'records', record);
  }
  await page.reload();
  const steps = page.getByRole('region', { name: 'Next steps' });
  await expect(steps.getByRole('checkbox')).toHaveCount(5);
  await steps.scrollIntoViewIfNeeded();
  const clip = await around(steps, 16, 640);
  await live(
    strip(page, 'applications-due-tick', clip),
    () =>
      steps
        .getByRole('checkbox', { name: 'Call the harbour master back' })
        .locator('xpath=ancestor::label')
        .click(),
    TICK,
  );
  await expect(steps.getByRole('checkbox')).toHaveCount(5);
  await moment(
    strip(page, 'applications-due-show-all', clip),
    () => steps.getByRole('button', { name: /^Show all/u }).click(),
    GLIDE,
  );
});

test('strips of the jobs: opened, filtered, searched and queued', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await openPage(page, extensionId, 'jobs', true);
  const row = (title: string) => page.getByText(title, { exact: true }).first();

  await moment(strip(page, 'jobs-open'), () => row('Dock Scheduler').click(), GLIDE);
  await expect(page.getByRole('article', { name: 'Dock Scheduler' })).toBeVisible();
  await moment(strip(page, 'jobs-other'), () => row('Product Designer').click(), QUICK);
  await expect(page.getByRole('article', { name: 'Product Designer' })).toBeVisible();

  await moment(
    strip(page, 'jobs-queue'),
    () =>
      page
        .getByRole('article', { name: 'Product Designer' })
        .getByRole('button', { name: 'Add to queue: Product Designer' })
        .click(),
    QUICK,
  );

  const filters = page.getByRole('group', { name: 'Filters' });
  await moment(
    strip(page, 'jobs-filter-open'),
    () => filters.getByRole('button', { name: /^Posted/u }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'jobs-filter-pick'),
    () => page.getByRole('option', { name: 'Past week' }).click(),
    GLIDE,
  );

  const search = page.getByRole('search', { name: 'Jobs' });
  await moment(
    strip(page, 'jobs-search'),
    async () => {
      // A letter typed, as a person does: a box filled by a script takes no key, so nothing moves.
      await search.getByRole('textbox', { name: 'Role or company' }).press('s');
    },
    GLIDE,
  );

  // The one queued above, taken out again where the queue is.
  await openPage(page, extensionId, 'applications', true);
  const queue = page.getByRole('region', { name: 'Applying for you' });
  await moment(
    strip(page, 'queue-remove'),
    async () => {
      await queue.getByText('Product Designer', { exact: true }).hover();
      await queue.getByRole('button', { name: 'Remove from queue: Product Designer' }).click();
    },
    GLIDE,
  );
});

test('strips of the stories: started, brought in, told, and marked', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await openPage(page, extensionId, 'stories', false);
  await moment(
    strip(page, 'stories-start'),
    () => page.getByRole('button', { name: 'Start interview practice' }).click(),
    GLIDE,
  );

  await fillDashboard(page, context, extensionId);
  await openPage(page, extensionId, 'stories', true);
  await moment(
    strip(page, 'stories-bring'),
    () => page.getByRole('button', { name: 'Bring one in' }).click(),
    QUICK,
  );
  await page.keyboard.press('Escape');
  await moment(
    strip(page, 'stories-tell'),
    () => page.getByRole('button', { name: /^Tell one about/u }).click(),
    GLIDE,
  );
  await page
    .getByRole('textbox')
    .first()
    .fill('Two leads wanted different launch dates, so I put both plans side by side.');
  await moment(
    strip(page, 'stories-tell-next'),
    () => page.getByRole('button', { name: 'Next', exact: true }).click(),
    GLIDE,
  );

  // A round of practice: a story read back and kept, and a question skipped.
  await openPage(page, extensionId, 'stories', true);
  await page.getByRole('button', { name: 'Bring one in' }).click();
  await moment(
    strip(page, 'stories-practice'),
    () => page.getByRole('menuitem', { name: 'Interview practice' }).click(),
    GLIDE,
  );
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await moment(strip(page, 'stories-practice-empty'), () => next.click(), GLIDE);
  // Told: what it has so far of what a good answer has, ticked beside it.
  await moment(
    strip(page, 'stories-practice-told'),
    () =>
      page
        .getByRole('textbox')
        .first()
        .fill('Two leads wanted different launch dates, so I put both plans side by side.'),
    GLIDE,
  );
  await moment(strip(page, 'stories-practice-heard'), () => next.click(), GLIDE);
  await moment(
    strip(page, 'stories-practice-kept'),
    () => page.getByRole('button', { name: 'These are right' }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'stories-practice-skip'),
    () => page.getByRole('button', { name: 'Skip this one' }).click(),
    GLIDE,
  );
  // Back on the page, the question it covered.
  await moment(
    strip(page, 'stories-practice-done'),
    () => page.getByRole('button', { name: 'Done for now' }).click(),
    GLIDE,
  );

  // A story's page: what questions it's good for, one more picked.
  await openPage(page, extensionId, 'stories', true);
  await page.getByText(STORY.label).first().click();
  await expect(page.getByRole('article', { name: STORY.label })).toBeVisible();
  await moment(
    strip(page, 'story-pick'),
    () => page.getByText('A mistake', { exact: true }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'story-pick-back'),
    () => page.getByRole('link', { name: 'Back to your stories' }).click(),
    GLIDE,
  );
});

test('strips of the interviews and profiles: an interview put on the board, one added, a part edited', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await openPage(page, extensionId, 'interviews', true);
  await moment(
    strip(page, 'interviews-choose-open'),
    () => page.getByRole('button', { name: /^Choose an application/u }).click(),
    GLIDE,
  );
  await moment(
    strip(page, 'interviews-choose-pick'),
    () => page.getByRole('option', { name: /^Fleet Planner/u }).click(),
    GLIDE,
  );
  // One sooner than the next, whose steps make way for its own.
  await page.getByRole('button', { name: 'Add an interview' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add an interview' });
  await dialog.getByRole('button', { name: /Which application\?/u }).click();
  await page.getByRole('option', { name: /^Fleet Planner/u }).click();
  await dialog
    .getByLabel('Day', { exact: true })
    .fill(new Date(Date.now() + 2 * DAY).toLocaleDateString('sv-SE'));
  await dialog.getByLabel('Time', { exact: true }).fill('10:00');
  await moment(
    strip(page, 'interviews-add-sooner'),
    () => dialog.getByRole('button', { name: 'Add interview' }).click(),
    GLIDE,
  );

  await openPage(page, extensionId, 'profiles', true);
  await moment(
    strip(page, 'profiles-edit'),
    () => page.getByRole('button', { name: /^Edit/u }).first().click(),
    GLIDE,
  );
  await page.getByRole('textbox', { name: 'Phone' }).fill('+1 555 0100 233');
  await moment(
    strip(page, 'profiles-done'),
    () => page.getByRole('button', { name: 'Done', exact: true }).click(),
    GLIDE,
  );
  // From the foot of a role's fields, as tall as the window.
  await page
    .getByRole('button', { name: /^Edit .*,/u })
    .first()
    .click();
  const remove = page.getByRole('button', { name: 'Remove this role' });
  await remove.scrollIntoViewIfNeeded();
  await moment(strip(page, 'profiles-remove'), () => remove.click(), GLIDE);
});

test('strips of the documents: a template picked, and all shown', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await openPage(page, extensionId, 'documents', true);
  const templates = page.getByRole('radiogroup', { name: 'Template' });
  await moment(
    strip(page, 'documents-template'),
    () => templates.getByText('Banner').click(),
    GLIDE,
  );
  await moment(
    strip(page, 'documents-show-all'),
    () => page.getByRole('button', { name: 'Show all 10 templates' }).click(),
    GLIDE,
  );
});

test('strips of a cover letter: started with a line of theirs, and one added', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-3/letter`);
  await page.reload();
  const lines = page.getByRole('group', { name: /line of yours/u }).getByRole('button');
  await expect(lines.first()).toBeVisible();
  const clip = await around(page.getByRole('textbox', { name: 'Paragraph 1' }), 48, 560);
  await live(strip(page, 'letter-start', clip), () => lines.first().click(), WRITTEN);
  await live(strip(page, 'letter-add', clip), () => lines.first().click(), WRITTEN);
});

test('strips of the settings: every employer shown, and a switch flipped', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await setUp(page);
  await fillDashboard(page, context, extensionId);
  // Invented employers, as many as fillfree starts with: this strip opens the whole list.
  await putRecord(page, 'fillfree', 'settings', { key: 'feedEmployers', value: EMPLOYERS });
  await openPage(page, extensionId, 'settings', true, 'jobs');
  // The employers' list, not the questions fillfree hasn't asked, which folds too.
  const all = page.locator('button[aria-controls="settings-feed-employers"]');
  await all.scrollIntoViewIfNeeded();
  // From the keyboard, so the pointer isn't left over the row that comes in under it.
  await all.focus();
  await moment(strip(page, 'settings-show-all'), () => all.press('Enter'), GLIDE);
  await openPage(page, extensionId, 'settings', true, 'privacy');
  const totals = page.getByRole('switch', { name: 'Send anonymous totals once a day' });
  await totals.scrollIntoViewIfNeeded();
  await moment(
    strip(
      page,
      'settings-switch',
      await around(totals.locator('xpath=ancestor::section[1]'), 16, 320),
    ),
    () => page.getByText('Send anonymous totals once a day', { exact: true }).click(),
    GLIDE,
  );
});
