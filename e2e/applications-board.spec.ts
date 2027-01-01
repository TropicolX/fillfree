import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { storedSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * The tracker's board on the built dashboard's Applications page: the applications kept, each in
 * its stage's column, by its job where the feed has it.
 */

const DAY = 24 * 60 * 60 * 1000;

const JOB = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'northwind/1',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: 'https://jobs.lever.co/northwind/1',
  application: { state: 'unknown' },
  alsoOn: [],
};

const record = (id: string, over: Record<string, unknown>) => ({
  id,
  createdAt: Date.now() - 9 * DAY,
  updatedAt: Date.now() - 9 * DAY,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title: '',
  stage: 'saved',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  // As migration 23 and the record's defaults keep every application.
  notes: '',
  steps: [],
  contacts: [],
  ...over,
});

test('the board shows each application in its stage, by its job where the feed has it', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r1', {
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: JOB.id,
      stage: 'screening',
      sentAt: Date.now() - 4 * DAY,
      sentBy: 'agent',
      moves: [{ to: 'screening', at: Date.now() - DAY }],
    }),
  );
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();

  const board = page.getByRole('region', { name: /^Your applications/ });
  await expect(board.getByRole('heading', { level: 2 })).toHaveText('Your applications 2');
  // By the job the feed has, not the page's own title.
  await expect(board.getByRole('grid', { name: 'Screening 1' })).toContainText('Fleet Planner');
  await expect(board.getByRole('grid', { name: 'Screening 1' })).toContainText('Northwind Freight');
  // Else by the page's own title.
  await expect(board.getByRole('grid', { name: 'Saved 1' })).toContainText('Harbour Pilot');
  await expect(board.getByRole('heading', { name: 'Withdrawn 0' })).toBeVisible();

  // Its stages are wider than the page at 700px: the board scrolls sideways, the page doesn't.
  await page.setViewportSize({ width: 700, height: 768 });
  const sideways = () =>
    board.evaluate((section) => {
      let row = section.querySelector('h3')?.parentElement;
      while (row !== null && row !== undefined && getComputedStyle(row).overflowX !== 'auto') {
        row = row.parentElement;
      }
      return row !== null && row !== undefined && row.scrollWidth > row.clientWidth;
    });
  // Once it has seen how wide it is now.
  await expect.poll(sideways).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test('the board reaches the window’s foot, all seven stages on screen, and is as tall as its cards past it', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const kept = (count: number) =>
    Promise.all(
      Array.from({ length: count }, (_, at) =>
        putRecord(
          page,
          'fillfree',
          'records',
          record(`r${String(at)}`, {
            title: `Harbour Pilot ${String(at + 1)}`,
            stage: at % 2 === 0 ? 'applied' : 'interviewing',
            sentAt: Date.now() - at * DAY,
          }),
        ),
      ),
    );
  await kept(3);
  await page.reload();
  const board = page.getByRole('region', { name: 'Your applications 3' });
  await expect(board.getByRole('grid', { name: 'Applied 2' })).toBeVisible();
  const boxOf = async (name: string) =>
    (await page.getByRole('grid', { name }).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  // The panel ends 16px short of the window, and the wells 28px short of the panel's edge.
  for (const name of ['Rejected 0', 'Withdrawn 0']) {
    const well = await boxOf(name);
    expect(well.y + well.height).toBeGreaterThan(900 - 16 - 28 - 16);
    expect(well.y + well.height).toBeLessThan(900 - 16 - 28);
    expect(well.x + well.width).toBeLessThan(1280);
  }
  const [offer, rejected] = [await boxOf('Offer 0'), await boxOf('Rejected 0')];
  expect(rejected.y - offer.y - offer.height).toBeCloseTo(8 + 2 * 8, 0);
  expect(offer.x + offer.width).toBeLessThan(1280);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900);

  await kept(30);
  await page.reload();
  const long = page.getByRole('grid', { name: 'Applied 15' });
  await expect(long).toBeVisible();
  // Past the window's foot, the page scrolls, and an empty stage is still as tall as the rest.
  expect((await boxOf('Applied 15')).height).toBeGreaterThan(900);
  expect((await boxOf('Offer 0')).height).toBe((await boxOf('Applied 15')).height);
  // The two it can end at stay at the window's foot over it.
  const pinned = await boxOf('Withdrawn 0');
  expect(pinned.y + pinned.height).toBe(900 - 16 - 8);
});

test('a card far down a long board is dropped on “Rejected” at the window’s foot, even on its “Show”', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  for (let at = 0; at < 12; at += 1) {
    const stage = at < 11 ? 'applied' : 'rejected';
    const sentAt = Date.now() - (at + 1) * DAY;
    await putRecord(
      page,
      'fillfree',
      'records',
      record(`r${String(at)}`, { title: `Harbour Pilot ${String(at + 1)}`, stage, sentAt }),
    );
  }
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  const card = board
    .getByRole('grid', { name: 'Applied 11' })
    .getByRole('row')
    .filter({ hasText: 'Harbour Pilot 6' });
  // Until the cards are in, the page is no longer than the window, and a scroll goes nowhere.
  await expect(card).toBeVisible();
  await page.mouse.move(600, 500);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
  await card.hover();
  await page.mouse.down();
  const show = page.getByRole('button', { name: 'Show Rejected, 1 application' });
  const on = (await show.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  // Nothing scrolled to reach it.
  expect(on.y).toBeLessThan(800);
  await page.mouse.move(on.x + on.width / 2, on.y + on.height / 2, { steps: 8 });
  await expect(board.getByRole('grid', { name: 'Rejected 1' })).toHaveAttribute('data-drop-target');
  await page.mouse.up();

  await expect(page.getByText('Moved to Rejected.')).toBeVisible();
  const after = page.getByRole('button', { name: 'Show Rejected, 2 applications' });
  await expect(after).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(400);
  // The toast stands over the wells, not on them.
  const toast = (await page.getByRole('alertdialog').boundingBox()) ?? { y: 800, height: 0 };
  const well = (await board.getByRole('grid', { name: 'Rejected 2' }).boundingBox()) ?? { y: 0 };
  expect(toast.y + toast.height).toBeLessThan(well.y - 8);

  await after.press('Enter');
  const rows = board.getByRole('grid', { name: 'Rejected 2' }).getByRole('row');
  await expect(rows).toHaveText([/Harbour Pilot 6/u, /Harbour Pilot 12/u]);
  await expect(rows.last()).toBeInViewport({ ratio: 1 });
  // From there a card goes back by its own menu, as from any column.
  await rows.last().hover();
  await page.getByRole('button', { name: 'Move: Harbour Pilot 12' }).click();
  await page.getByRole('menuitem', { name: 'Screening' }).click();
  await expect(board.getByRole('grid', { name: 'Screening 1' })).toContainText('Harbour Pilot 12');
});

test('a card moved from its menu stays moved, and Undo puts it back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });

  // On the card first, as a pointer is: "Move" shows on its card's hover.
  await board.getByRole('link', { name: 'Harbour Pilot', exact: true }).hover();
  await board.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
  await page.getByRole('menuitem', { name: 'Interviewing' }).click();
  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(page.getByText('Moved to Interviewing.')).toBeVisible();

  // Kept: the page opened again has it there.
  await page.reload();
  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await board.getByRole('link', { name: 'Harbour Pilot', exact: true }).hover();
  await board.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
  await page.getByRole('menuitem', { name: 'Offer' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(board.getByRole('heading', { name: 'Offer 0' })).toBeVisible();
});

test('a card dragged by pointer goes to the top of the column it’s let go over', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  const card = board.getByRole('grid', { name: 'Saved 1' }).getByRole('row');

  await card.dragTo(board.getByRole('grid', { name: 'Interviewing 0' }));

  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(page.getByText('Moved to Interviewing.')).toBeVisible();
});

test('a card dragged by its title is carried from the card, not its link', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  const title = board.getByRole('grid', { name: 'Saved 1' }).getByRole('link');
  const started = page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        document.addEventListener(
          'dragstart',
          (event) => {
            resolve(event.target instanceof Element ? event.target.getAttribute('role') : null);
          },
          { once: true, capture: true },
        );
      }),
  );

  await title.dragTo(board.getByRole('grid', { name: 'Interviewing 0' }));

  // The card is what's dragged, as from anywhere else on it.
  expect(await started).toBe('row');
  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(page).toHaveURL(/#\/applications$/u);
});

test('a card’s title opens its page, and back on the board focus is on the card', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r1', {
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: JOB.id,
      stage: 'screening',
      sentAt: Date.now() - 4 * DAY,
      sentBy: 'agent',
    }),
  );
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });

  await board.getByRole('link', { name: 'Fleet Planner' }).click();

  await expect(page).toHaveURL(/#\/applications\/r1$/u);
  const opened = page.getByRole('article', { name: 'Fleet Planner' });
  await expect(opened.getByRole('heading', { level: 2 })).toBeFocused();
  await expect(opened).toContainText('Northwind Freight · Ystad, Sweden');
  await expect(board).toBeHidden();

  await page.goBack();
  await expect(board.getByRole('grid', { name: 'Screening 1' }).getByRole('row')).toBeFocused();

  await page.goForward();
  await opened.getByRole('link', { name: 'See the job' }).click();
  await expect(page).toHaveURL(/#\/jobs\/job-1$/u);
  await expect(page.getByRole('heading', { level: 2, name: 'Fleet Planner' })).toBeVisible();
});

test('notes typed on an application’s page are kept a second after the last key', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r3`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r3', { title: 'Harbour Pilot', notes: 'Ask about the night rota.' }),
  );
  await page.reload();
  const notes = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('textbox', { name: 'Notes' });
  await expect(notes).toHaveValue('Ask about the night rota.');

  await notes.fill('Ask about the night rota. Called back on Monday.');
  // Kept with the focus still in the box, so by the pause and not by leaving it; read from the
  // store before the reload, which could cut the write short.
  await expect
    .poll(
      async () => ((await readStore(page, 'fillfree', 'records', 'r3')) as { notes: string }).notes,
    )
    .toBe('Ask about the night rota. Called back on Monday.');
  await expect(notes).toBeFocused();
  await page.reload();
  await expect(notes).toHaveValue('Ask about the night rota. Called back on Monday.');
});

test('a next step added and ticked on an application’s page is kept', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r4`);
  await putRecord(page, 'fillfree', 'records', record('r4', { title: 'Harbour Pilot' }));
  await page.reload();
  const steps = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Next steps' });

  await steps.getByRole('textbox', { name: 'Add a next step' }).fill('Call the recruiter back');
  await steps.getByLabel('Due (optional)').fill('2026-12-18');
  await steps.getByRole('button', { name: 'Add' }).click();
  await expect(steps.getByRole('checkbox', { name: 'Call the recruiter back' })).toBeAttached();
  await steps.getByText('Call the recruiter back').click();
  await expect(steps.getByRole('button', { name: 'Show done steps (1)' })).toBeVisible();

  // Read from the store before the reload, which could cut the write short.
  await expect
    .poll(async () => {
      const kept = (await readStore(page, 'fillfree', 'records', 'r4')) as {
        steps: { words: string; due?: string; doneAt?: number }[];
      };
      return kept.steps.map(({ words, due, doneAt }) => [words, due, doneAt !== undefined]);
    })
    .toEqual([['Call the recruiter back', '2026-12-18', true]]);
  await page.reload();
  await expect(steps.getByRole('button', { name: 'Show done steps (1)' })).toBeVisible();
});

test('a step due is listed on the Applications page, linked to its page, and ticked there', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r4', {
      title: 'Harbour Pilot',
      company: 'Brightwater Ports',
      steps: [
        { id: 's1', words: 'Call the recruiter back', at: 1, due: '2026-12-18' },
        { id: 's2', words: 'Ask about the rota', at: 2 },
      ],
    }),
  );
  await page.reload();
  const due = page.getByRole('region', { name: 'Next steps' });
  // Only the one with a day.
  await expect(due.getByRole('checkbox')).toHaveCount(1);

  await due.getByRole('link', { name: 'Harbour Pilot · Brightwater Ports' }).click();
  await expect(page.getByRole('article', { name: 'Harbour Pilot' })).toBeVisible();
  await page.goBack();
  await due.getByText('Call the recruiter back').click();
  await expect(page.getByText('Next step done.')).toBeVisible();

  // Read from the store before the reload, which could cut the write short.
  await expect
    .poll(async () => {
      const kept = (await readStore(page, 'fillfree', 'records', 'r4')) as {
        steps: { id: string; doneAt?: number }[];
      };
      return kept.steps.map(({ id, doneAt }) => [id, doneAt !== undefined]);
    })
    .toEqual([
      ['s1', true],
      ['s2', false],
    ]);
  await page.reload();
  await expect(page.getByRole('region', { name: /^Your applications/ })).toBeVisible();
  await expect(due).toHaveCount(0);
});

test('the rail counts the steps due today or before, and the interviews still to come', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  // Today in the browser's own time, as a date field writes it.
  const today = await page.evaluate(() => {
    const day = new Date();
    const two = (part: number) => String(part).padStart(2, '0');
    return `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  });
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r4', {
      title: 'Harbour Pilot',
      company: 'Brightwater Ports',
      stage: 'interviewing',
      steps: [
        { id: 's1', words: 'Call the recruiter back', at: 1, due: today },
        { id: 's2', words: 'Send the portfolio', at: 2, due: '2099-01-01' },
      ],
    }),
  );
  await putRecord(page, 'fillfree', 'interviews', {
    uid: 'interview-1',
    calendarId: 'calendar-1',
    recordId: 'r4',
    title: 'Interview: Harbour Pilot',
    start: Date.now() + DAY,
    end: Date.now() + DAY + 60 * 60 * 1000,
    place: '',
    people: [],
    foundAt: 1,
  });
  await page.reload();
  const rail = page.getByRole('navigation', { name: 'fillfree' });
  const applications = rail.getByRole('link', { name: /^Applications/ });

  await expect(applications).toHaveAccessibleName('Applications 1 step due');
  await expect(rail.getByRole('link', { name: /^Interviews/ })).toHaveAccessibleName(
    'Interviews 1 coming up',
  );
  // Ticked, it's counted no more: the rail reads what's kept again as it changes.
  await page
    .getByRole('region', { name: 'Next steps' })
    .getByText('Call the recruiter back')
    .click();
  await expect(page.getByText('Next step done.')).toBeVisible();
  await expect(applications).toHaveAccessibleName('Applications');
});

test('the address a reminder of several steps opens starts the page at “Next steps”', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r4', {
      title: 'Harbour Pilot',
      company: 'Brightwater Ports',
      steps: [
        { id: 's1', words: 'Call the recruiter back', at: 1, due: '2026-12-18' },
        { id: 's2', words: 'Post the signed form', at: 2, due: '2026-12-18' },
      ],
    }),
  );
  await page.goto(
    `chrome-extension://${extensionId}/dashboard.html?focus=next-steps#/applications`,
  );

  const heading = page
    .getByRole('region', { name: 'Next steps' })
    .getByRole('heading', { name: 'Next steps' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('a weekly goal set in the page’s head counts this week’s sent, and is kept', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r5', {
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'applied',
      sentAt: Date.now(),
      sentBy: 'person',
    }),
  );
  // Saved, not sent: not counted.
  await putRecord(page, 'fillfree', 'records', record('r6', { title: 'Harbour Pilot' }));
  await page.reload();
  const head = page.locator('main header').first();
  await expect(head.getByText('1 sent so far, this week')).toBeVisible();

  await head.getByRole('button', { name: 'Set a weekly goal' }).click();
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await expect(head.getByText('1 sent so far, 1 of 5 this week')).toBeVisible();
  await expect.poll(() => storedSetting(page, 'weeklyGoal')).toBe(5);

  await page.reload();
  await expect(head.getByText('1 sent so far, 1 of 5 this week')).toBeVisible();

  // The Jobs head says the same week, where the week's applications start.
  await putRecord(page, 'fillfree', 'jobs', {
    id: 'job-1',
    createdAt: 1,
    updatedAt: 1,
    source: 'greenhouse',
    sourceId: 'island-lines/1',
    title: 'Second Officer',
    company: 'Island Lines',
    place: 'Bergen, Norway',
    listing: 'https://job-boards.greenhouse.io/island-lines/jobs/1',
    application: { state: 'unknown' },
    alsoOn: [],
  });
  await page
    .getByRole('navigation', { name: 'fillfree' })
    .getByRole('link', { name: 'Jobs' })
    .click();
  await expect(head.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await expect(head.getByText('1 sent so far, 1 of 5 this week')).toBeVisible();
});

test('an application added by hand from the empty page is on the board, kept, and its page has its stage', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await page.getByRole('button', { name: 'add an application' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add an application' });
  await page.keyboard.type('Deck Officer');
  await dialog.getByRole('textbox', { name: 'Company (optional)' }).fill('Island Lines');
  await dialog.getByRole('button', { name: /Stage/ }).click();
  await page.getByRole('option', { name: 'Screening' }).click();
  await dialog.getByRole('button', { name: 'Add application' }).click();

  const board = page.getByRole('region', { name: 'Your applications 1' });
  const card = board.getByRole('grid', { name: 'Screening 1' }).getByRole('row');
  await expect(card).toBeFocused();
  await expect(page.getByText('Added to Screening.')).toBeVisible();
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  expect(ids).toHaveLength(1);
  expect(await readStore(page, 'fillfree', 'records', ids[0])).toMatchObject({
    title: 'Deck Officer',
    company: 'Island Lines',
    stage: 'screening',
    byHand: { stage: 'screening' },
    sentBy: 'person',
  });

  await page.reload();
  await board.getByRole('link', { name: 'Deck Officer' }).click();
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveText([/^Added to Screening/u]);
  await expect(page.getByRole('link', { name: 'Open its page' })).toHaveCount(0);
});

test('“Download CSV” gives a file of every application, a row each, as a spreadsheet reads it', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r7', {
      title: '=Deck Officer',
      company: 'Island Lines, North',
      stage: 'applied',
      sentAt: Date.now(),
      sentBy: 'person',
      notes: 'Asked about the "night" routes.\nCall back.',
    }),
  );
  await page.reload();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const file = await downloading;
  const day = await page.evaluate(() => {
    const now = new Date();
    const two = (part: number) => String(part).padStart(2, '0');
    return `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
  expect(file.suggestedFilename()).toBe(`fillfree-applications-${day}.csv`);
  const text = (await readFile(await file.path())).toString('utf8');
  const added = await page.evaluate(
    (at) => {
      const then = new Date(at);
      const two = (part: number) => String(part).padStart(2, '0');
      return `${String(then.getFullYear())}-${two(then.getMonth() + 1)}-${two(then.getDate())}`;
    },
    Date.now() - 9 * DAY,
  );
  expect(text).toBe(
    '\uFEFFTitle,Company,Stage,Added on,Applied on,Link,Next step,Next step due,Notes,Contacts\r\n' +
      `'=Deck Officer,"Island Lines, North",Applied,${added},${day},https://jobs.lever.co/northwind/r7/apply,,,` +
      '"Asked about the ""night"" routes.\nCall back.",\r\n',
  );
  await expect(
    page.getByText(`CSV made: fillfree-applications-${day}.csv.`, { exact: false }),
  ).toBeVisible();
});

test('applications imported from a CSV are on the board at the stage chosen, kept, a job already kept left out', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r7', { title: 'Fleet Planner' }));
  await page.reload();

  // As a sheet's template writes it: no byte order mark, names with spaces after them.
  const csv =
    'Company Name ,Job Title,Date Applied,Job Link,Location\r\n' +
    'Island Lines,Deck Officer,2026-12-03,careers.example.com/deck,Port\r\n' +
    'Harbourline,Purser,,,\r\n' +
    'Northwind Freight,Fleet Planner,,https://jobs.lever.co/northwind/r7/apply,';
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a CSV' }).click();
  await (
    await choosing
  ).setFiles({ name: 'job-search.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const sheet = page.getByRole('dialog', { name: 'Import applications' });
  await expect(sheet.getByText('From job-search.csv: 3 rows.')).toBeVisible();
  await expect(
    sheet.getByText('2 to add. Left out: 1 already in your applications.'),
  ).toBeVisible();
  await sheet.getByRole('button', { name: /Every application goes to$/u }).click();
  await page.getByRole('option', { name: 'Interviewing' }).click();
  await sheet.getByRole('button', { name: 'Import 2 applications' }).click();

  await expect(page.getByText('Imported 2 applications.')).toBeVisible();
  const board = page.getByRole('region', { name: 'Your applications 3' });
  await expect(board.getByRole('grid', { name: 'Interviewing 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import a CSV' })).toBeFocused();
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  expect(ids).toHaveLength(3);
  const kept = await Promise.all(ids.map((id) => readStore(page, 'fillfree', 'records', id)));
  expect(kept.find((one) => (one as { title: string }).title === 'Deck Officer')).toMatchObject({
    company: 'Island Lines',
    address: 'https://careers.example.com/deck',
    stage: 'interviewing',
    imported: { stage: 'interviewing' },
    sentBy: 'person',
  });

  await page.reload();
  await board.getByRole('link', { name: 'Deck Officer' }).click();
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveText([
    /^Imported, at Interviewing/u,
    /^Applied/u,
  ]);
});

test('a next step edited, deleted and put back on an application’s page is kept', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r4`);
  const at = Date.now() - DAY;
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r4', {
      title: 'Harbour Pilot',
      steps: [
        { id: 's1', words: 'Call the recruiter back', at },
        { id: 's2', words: 'Send the right-to-work form', due: '2026-12-18', at },
      ],
    }),
  );
  await page.reload();
  const steps = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Next steps' });
  const kept = async () => {
    const shown = (await readStore(page, 'fillfree', 'records', 'r4')) as {
      steps: { id: string; words: string; due?: string }[];
    };
    return shown.steps.map(({ id, words, due }) => [id, words, due]);
  };

  await steps.getByRole('button', { name: 'More: Send the right-to-work form' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await steps.getByRole('textbox', { name: 'Next step', exact: true }).fill('Send the signed form');
  await page.keyboard.press('Enter');
  await expect(steps.getByRole('checkbox', { name: 'Send the signed form' })).toBeFocused();

  await steps.getByRole('button', { name: 'More: Call the recruiter back' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(steps.getByRole('checkbox', { name: 'Call the recruiter back' })).not.toBeAttached();
  await expect.poll(kept).toEqual([['s2', 'Send the signed form', '2026-12-18']]);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(steps.getByRole('checkbox', { name: 'Call the recruiter back' })).toBeFocused();
  // Read from the store before the reload, which could cut the write short.
  await expect.poll(kept).toEqual([
    ['s1', 'Call the recruiter back', undefined],
    ['s2', 'Send the signed form', '2026-12-18'],
  ]);
  await page.reload();
  await expect(steps.getByRole('checkbox', { name: 'Call the recruiter back' })).toBeAttached();
});

test('a contact added on an application’s page is kept', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r4`);
  await putRecord(page, 'fillfree', 'records', record('r4', { title: 'Harbour Pilot' }));
  await page.reload();
  const contacts = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Contacts' });

  await contacts.getByRole('button', { name: 'Add a contact' }).click();
  await contacts.getByRole('textbox', { name: 'Name', exact: true }).fill('Ada Okafor');
  await contacts.getByRole('textbox', { name: 'Email', exact: true }).fill('ada@northwind.example');
  await contacts.getByRole('textbox', { name: 'Link', exact: true }).fill('linkedin.com/in/ada');
  await contacts.getByRole('button', { name: 'Save contact' }).click();
  await expect(contacts.getByRole('link', { name: 'linkedin.com/in/ada' })).toBeVisible();

  // Read from the store before the reload, which could cut the write short.
  await expect
    .poll(async () => {
      const kept = (await readStore(page, 'fillfree', 'records', 'r4')) as {
        contacts: { name: string; email?: string; link?: string }[];
      };
      return kept.contacts.map(({ name, email, link }) => [name, email, link]);
    })
    .toEqual([['Ada Okafor', 'ada@northwind.example', 'https://linkedin.com/in/ada']]);
  await page.reload();
  await expect(contacts.getByText('Ada Okafor')).toBeVisible();
});

test('someone a job’s Hacker News post names is added as a contact, and kept', async ({
  page,
  context,
  extensionId,
}) => {
  // The post the job came from, as Hacker News' API answers for it.
  await context.route('https://hacker-news.firebaseio.com/v0/item/4242.json', (route) =>
    route.fulfill({
      json: {
        by: 'kofi_a',
        id: 4242,
        type: 'comment',
        text: 'Brightwater Ports | Harbour Pilot | Tema<p>Questions? Email Ama Mensah at ama@brightwater.example. Apply at jobs@brightwater.example.',
      },
    }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r9`);
  await putRecord(page, 'fillfree', 'jobs', {
    ...JOB,
    id: 'job-9',
    source: 'hn-who-is-hiring',
    sourceId: '4242',
    title: 'Harbour Pilot',
    company: 'Brightwater Ports',
    listing: 'https://news.ycombinator.com/item?id=4242',
  });
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r9', { title: 'Harbour Pilot', jobId: 'job-9', company: 'Brightwater Ports' }),
  );
  await page.reload();
  const contacts = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Contacts' });
  const find = contacts.getByRole('group', { name: 'Find people' });

  await expect(find.getByRole('button', { name: 'Add kofi_a to contacts' })).toBeVisible();
  await find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).click();
  await expect(contacts.getByRole('link', { name: 'ama@brightwater.example' })).toBeVisible();
  await expect(find.getByRole('button', { name: 'Add kofi_a to contacts' })).toBeFocused();

  await expect
    .poll(async () => {
      const kept = (await readStore(page, 'fillfree', 'records', 'r9')) as {
        contacts: { name: string; email?: string }[];
      };
      return kept.contacts.map(({ name, email }) => [name, email]);
    })
    .toEqual([['Ama Mensah', 'ama@brightwater.example']]);
  await page.reload();
  await expect(contacts.getByText('Ama Mensah')).toBeVisible();
  // Kept, they aren't offered again.
  await expect(find.getByRole('button', { name: 'Add kofi_a to contacts' })).toBeVisible();
  await expect(find.getByRole('button', { name: 'Add Ama Mensah to contacts' })).toHaveCount(0);
});

test.describe('with the company’s site allowed', () => {
  test.use({ grantedSites: ['https://*.harbourline.example/*'] });

  test('someone the company’s own site names is found at a press, and added', async ({
    page,
    context,
    extensionId,
  }) => {
    await context.route('https://hacker-news.firebaseio.com/v0/item/4343.json', (route) =>
      route.fulfill({
        json: {
          by: 'esi_o',
          id: 4343,
          type: 'comment',
          text: 'Harbourline | Deck Officer | Accra<p><a href="https:&#x2F;&#x2F;harbourline.example">https:&#x2F;&#x2F;harbourline.example</a>',
        },
      }),
    );
    const asked: string[] = [];
    await context.route('https://harbourline.example/**', (route) => {
      asked.push(route.request().url());
      const team = '<h2>Our team</h2><h3>Ato Kwarteng</h3><p>Head of Talent</p>';
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: route.request().url().endsWith('/team')
          ? `<!doctype html><main>${team}</main>`
          : '<!doctype html><nav><a href="/team">Team</a></nav><main><h1>Harbourline</h1></main>',
      });
    });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r10`);
    await putRecord(page, 'fillfree', 'jobs', {
      ...JOB,
      id: 'job-10',
      source: 'hn-who-is-hiring',
      sourceId: '4343',
      title: 'Deck Officer',
      company: 'Harbourline',
      listing: 'https://news.ycombinator.com/item?id=4343',
    });
    await putRecord(
      page,
      'fillfree',
      'records',
      record('r10', { title: 'Deck Officer', jobId: 'job-10', company: 'Harbourline' }),
    );
    await page.reload();
    const contacts = page
      .getByRole('article', { name: 'Deck Officer' })
      .getByRole('region', { name: 'Contacts' });
    const find = contacts.getByRole('group', { name: 'Find people' });

    await find.getByRole('button', { name: 'Look for people on harbourline.example' }).click();

    const ato = find.getByRole('button', { name: 'Add Ato Kwarteng to contacts' });
    await expect(ato).toBeFocused();
    await expect(find.getByText('On harbourline.example', { exact: true })).toBeVisible();
    expect(asked).toEqual(['https://harbourline.example/', 'https://harbourline.example/team']);

    await ato.click();
    await expect(contacts.getByText('Ato Kwarteng', { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const kept = (await readStore(page, 'fillfree', 'records', 'r10')) as {
          contacts: { name: string; role?: string; link?: string }[];
        };
        return kept.contacts.map(({ name, role, link }) => [name, role, link]);
      })
      .toEqual([
        [
          'Ato Kwarteng',
          'Head of Talent',
          'https://harbourline.example/team#:~:text=Ato%20Kwarteng',
        ],
      ]);
  });
});

test('a contact edited, deleted and put back on an application’s page is kept', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r4`);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r4', {
      title: 'Harbour Pilot',
      contacts: [
        { id: 'c1', name: 'Ada Okafor', role: 'Recruiter' },
        { id: 'c2', name: 'Ben Hale' },
      ],
    }),
  );
  await page.reload();
  const contacts = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Contacts' });
  const kept = async () => {
    const shown = (await readStore(page, 'fillfree', 'records', 'r4')) as {
      contacts: { id: string; name: string; role?: string }[];
    };
    return shown.contacts.map(({ id, name, role }) => [id, name, role]);
  };

  await contacts.getByRole('button', { name: 'More: Ada Okafor' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await contacts.getByRole('textbox', { name: 'Role', exact: true }).fill('Head of talent');
  await page.keyboard.press('Enter');
  await expect(contacts.getByRole('button', { name: 'More: Ada Okafor' })).toBeFocused();

  await contacts.getByRole('button', { name: 'More: Ben Hale' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(contacts.getByText('Ben Hale')).not.toBeAttached();
  await expect.poll(kept).toEqual([['c1', 'Ada Okafor', 'Head of talent']]);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(contacts.getByRole('button', { name: 'More: Ben Hale' })).toBeFocused();
  // Read from the store before the reload, which could cut the write short.
  await expect.poll(kept).toEqual([
    ['c1', 'Ada Okafor', 'Head of talent'],
    ['c2', 'Ben Hale', undefined],
  ]);
  await page.reload();
  await expect(contacts.getByText('Ben Hale')).toBeVisible();
});

test('a card’s day keeps its line beside the grip and Move', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  // One of the widest days a card shows, and this year's, so it's written without the year.
  const sentAt = new Date(new Date().getFullYear(), 10, 30).getTime();
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r3', { title: 'Fleet Planner', stage: 'applied', sentAt, sentBy: 'agent' }),
  );
  await page.reload();

  const day = page.getByRole('grid', { name: 'Applied 1' }).getByText('Since Nov 30');
  const lines = await day.evaluate((words) => {
    const range = document.createRange();
    range.selectNodeContents(words);
    return range.getClientRects().length;
  });
  expect(lines).toBe(1);
});

test('a card dragged by pointer isn’t offered its own column', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  // Two in another column, so its own has room under it.
  for (const id of ['r3', 'r4']) {
    const sent = { stage: 'applied', sentAt: Date.now() - DAY, sentBy: 'agent' };
    await putRecord(page, 'fillfree', 'records', record(id, { title: 'Dock Scheduler', ...sent }));
  }
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  const saved = board.getByRole('grid', { name: 'Saved 1' });
  const interviewing = board.getByRole('grid', { name: 'Interviewing 0' });
  const card = await saved.getByRole('row').boundingBox();
  const well = await saved.boundingBox();
  const there = await interviewing.boundingBox();
  if (card === null || well === null || there === null) throw new Error('No board to drag on.');

  await page.mouse.move(card.x + 40, card.y + 20);
  await page.mouse.down();
  await page.mouse.move(there.x + 40, there.y + 20, { steps: 10 });
  await expect(interviewing).toHaveAttribute('data-drop-target');
  // Back over where it came from, under the card: nowhere to drop it.
  await page.mouse.move(well.x + 40, well.y + well.height - 20, { steps: 10 });
  await expect(interviewing).not.toHaveAttribute('data-drop-target');
  await expect(saved).not.toHaveAttribute('data-drop-target');
  await page.mouse.up();

  await expect(board.getByRole('grid', { name: 'Saved 1' })).toContainText('Harbour Pilot');
  await expect(page.getByText(/^Moved to/)).toHaveCount(0);
});

/** Whether a column's well is all in sight on the board, and the page hasn't moved sideways. */
const inSight = (page: Page, name: string) =>
  page.getByRole('grid', { name }).evaluate((grid) => {
    const column = grid.parentElement?.getBoundingClientRect();
    // The box it scrolls sideways in.
    let scroller = grid.parentElement?.parentElement;
    while (
      scroller !== null &&
      scroller !== undefined &&
      getComputedStyle(scroller).overflowX !== 'auto'
    ) {
      scroller = scroller.parentElement;
    }
    const board = scroller?.getBoundingClientRect();
    const html = document.documentElement;
    return (
      column !== undefined &&
      board !== undefined &&
      column.left >= board.left &&
      column.right <= board.right &&
      window.scrollX === 0 &&
      html.scrollWidth <= html.clientWidth
    );
  });

/** An application at each of the stages, all five from Saved to Offer unless it's told which. */
async function fromSavedToOffer(
  page: Page,
  stages = ['saved', 'applied', 'screening', 'interviewing', 'offer'],
) {
  for (const stage of stages) {
    // Today's, so no card's day has last year's with it, which takes a second line.
    const now = { createdAt: Date.now(), updatedAt: Date.now() };
    const sent = stage === 'saved' ? {} : { sentAt: Date.now(), sentBy: 'agent' };
    const at = record(`r-${stage}`, { title: 'Harbour Pilot', stage, ...now, ...sent });
    await putRecord(page, 'fillfree', 'records', at);
  }
}

test('Tab to an empty column past the board’s edge brings it into sight', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await fromSavedToOffer(page, ['saved', 'applied', 'screening']);
  await page.reload();
  expect(await inSight(page, 'Offer 0')).toBe(false);

  await page.getByRole('grid', { name: 'Screening 1' }).getByRole('row').focus();
  // Past the card's title, its grip and its Move, to the column after.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');

  for (const name of ['Interviewing 0', 'Offer 0']) {
    await expect(page.getByRole('grid', { name })).toBeFocused();
    await expect.poll(() => inSight(page, name)).toBe(true);
    await page.keyboard.press('Tab');
  }
});

test('a card carried from the keyboard brings each column it would drop in into sight', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await fromSavedToOffer(page);
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });
  expect(await inSight(page, 'Offer 1')).toBe(false);

  await board.getByRole('grid', { name: 'Saved 1' }).getByRole('row').focus();
  // Past its title, to its grip.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(board.getByRole('grid', { name: 'Applied 1' })).toHaveAttribute('data-drop-target');
  for (const name of ['Screening 1', 'Interviewing 1', 'Offer 1', 'Rejected 0', 'Withdrawn 0']) {
    await page.keyboard.press('Tab');
    await expect(board.getByRole('grid', { name })).toHaveAttribute('data-drop-target');
    if (name.endsWith('0')) await expect(board.getByRole('grid', { name })).toBeInViewport();
    else await expect.poll(() => inSight(page, name)).toBe(true);
  }
  await page.keyboard.press('Escape');
});

test('an application deleted from its page is off the board and out of the queue, and Undo puts both back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const address = 'https://jobs.lever.co/northwind/r5/apply';
  const theirs = record('r5', { title: 'Harbour Pilot', notes: 'Ask about the night shift.' });
  const waiting = { createdAt: 1, updatedAt: 1, title: 'Harbour Pilot', state: 'waiting' };
  await putRecord(page, 'fillfree', 'records', theirs);
  await putRecord(page, 'fillfree', 'records', record('r6', { title: 'Deck Officer' }));
  await putRecord(page, 'fillfree', 'queue', { id: 'q1', address, ...waiting });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r5`);
  await page.reload();

  await page.getByRole('button', { name: 'Delete application' }).click();
  await expect(page.getByText('Application deleted.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your applications 1' })).toBeFocused();
  await expect.poll(() => readStore(page, 'fillfree', 'records')).toEqual(['r6']);
  expect(await readStore(page, 'fillfree', 'queue')).toEqual([]);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('row', { name: 'Harbour Pilot' })).toBeFocused();
  expect(await readStore(page, 'fillfree', 'records', 'r5')).toEqual(theirs);
  expect(await readStore(page, 'fillfree', 'queue')).toEqual(['q1']);
});
