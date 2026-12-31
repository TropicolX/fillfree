import type { Locator, Page, Route } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { putSetting, storedSetting } from './onboarding-steps';
import { part } from './settings-parts';
import { answerBoards } from './sites';
import { splitAtHyphens } from '../src/ui/components/whole.fixture';
import { clearStore, putRecord, readStore } from './storage';
import { connectAis } from './your-ais';

// Ollama's site, allowed as the person allows it when they connect it: settings asks the browser
// for a connection's site each time it asks the connection anything (SPEC 2.7), and with the
// site allowed already the browser says yes without showing its question.
test.use({ grantedSites: ['http://localhost/*'] });

/** Settings' parts, by their tiles' names. */
const PARTS = [
  'Your AI',
  'Applying',
  'Jobs and reminders',
  'Privacy and data',
  'Look and help',
] as const;

test('the theme choice applies at once, survives a reload, and can follow the system again', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/look`);
  const html = page.locator('html');
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await expect(theme.getByRole('radio', { name: 'System' })).toBeChecked();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await theme.getByText('Dark', { exact: true }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  // The choice is saved to the extension's database (its settings table) without waiting on the
  // screen, so the test waits for the write before reloading.
  const stored = () =>
    page.evaluate(
      () =>
        new Promise<unknown>((found) => {
          const opening = indexedDB.open('fillfree');
          opening.onsuccess = () => {
            const read = opening.result
              .transaction('settings')
              .objectStore('settings')
              .get('theme');
            read.onsuccess = () => {
              found((read.result as { value?: unknown } | undefined)?.value);
              opening.result.close();
            };
          };
        }),
    );
  await expect.poll(stored).toBe('dark');

  // Saved: a fresh load of the dashboard comes up dark.
  await page.reload();
  await expect(theme.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await theme.getByText('System', { exact: true }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('each setting kept as it’s changed says so where it was pressed, one at a time', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  const saved = page.locator('[aria-hidden="true"]').getByText('Saved', { exact: true });
  // Choices and switches say it at the end of their own words.
  for (const [words, at] of [
    ['Review every step', 'Applying'],
    ['Keep it close to how I said it', 'Applying'],
    ['Remind me when a next step is due', 'Jobs and reminders'],
    ['Send anonymous totals once a day', 'Privacy and data'],
  ] as const) {
    await part(page, at).click();
    const choice = page.locator('label').filter({ hasText: words });
    await choice.click();
    await expect(choice.getByText('Saved', { exact: true })).toBeVisible();
    await expect(saved).toHaveCount(1);
  }
  // A segmented control has it beside it, on its line.
  for (const [group, option, at] of [
    ['How many queued applications at once', 'Three', 'Applying'],
    ['Contractions', 'Write words out', 'Applying'],
    ['Words', 'Formal', 'Applying'],
    ['Theme', 'Dark', 'Look and help'],
  ] as const) {
    await part(page, at).click();
    const control = page.getByRole('radiogroup', { name: group, exact: true });
    await control.getByText(option, { exact: true }).click();
    await expect
      .poll(async () => {
        const [at, track] = await Promise.all([
          saved.boundingBox({ timeout: 1000 }).catch(() => null),
          control.boundingBox(),
        ]);
        if (at === null || track === null) return 'not shown';
        const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
        const after = at.x - (track.x + track.width);
        return Math.abs(middle(at) - middle(track)) < 4 && after > 0 && after < 48;
      })
      .toBe(true);
    await expect(saved).toHaveCount(1);
  }
});

/** What a part is doing, by its animations: opening down to its foot, moving, or fading in. */
const doing = (part: Locator) =>
  part.evaluate((element) =>
    element.getAnimations().map(({ effect }) => {
      const [first] = effect instanceof KeyframeEffect ? effect.getKeyframes() : [];
      if (first?.['clipPath'] !== undefined) return 'opens';
      return first?.['opacity'] === undefined ? 'moves' : 'fades';
    }),
  );

/** Slows what moves, so it's read on its way; or has it at its own pace again. */
const slow = (page: Page, slowed = true) =>
  page.evaluate(
    (to) => {
      for (const token of ['--duration-quick', '--duration-base', '--duration-slow']) {
        document.documentElement.style.setProperty(token, to);
      }
    },
    slowed ? '20000ms' : '',
  );

/** Takes everything on its way to where it's going. */
const arrive = (page: Page) =>
  page.evaluate(() => {
    for (const each of document.getAnimations()) {
      if (Number.isFinite(each.effect?.getComputedTiming().endTime)) each.finish();
    }
  });

test('what a press opens on Settings opens down, and what’s under it goes down with it', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  // More employers in their feed than show at first.
  await putSetting(
    page,
    'feedEmployers',
    ['Kelpline', 'Tidewater', 'Nordhamn', 'Harbourside', 'Fjordvik', 'Brightwater', 'Pellworm'].map(
      (company) => ({ board: 'lever', name: company.toLowerCase(), company }),
    ),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  const section = (name: string) =>
    page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });
  const [applying, writing, feed, sites, data] = [
    section('Applying for you'),
    section('How fillfree writes as you'),
    section('Job feed'),
    section('Sites fillfree may use'),
    section('Your data'),
  ];
  const employers = feed.getByRole('list', { name: 'Employers in your feed' });
  await expect(writing.getByRole('button', { name: 'Choose them myself' })).toBeVisible();

  await slow(page);

  // The daily limit, under its choice.
  await applying.getByText('Submit for me', { exact: true }).click();
  await expect.poll(() => doing(applying.locator('[data-opens]'))).toEqual(['opens']);
  const pace = applying.locator('[data-glide]').filter({ hasText: 'How many queued' });
  expect(await doing(pace)).toEqual(['moves']);
  expect(await doing(writing)).toEqual(['moves']);
  await arrive(page);

  // Each choice about their writing, where only those it has words for showed.
  await writing.getByRole('button', { name: 'Choose them myself' }).click();
  await expect
    .poll(() => doing(writing.locator('[data-opens]').filter({ hasText: 'Sentences' })))
    .toEqual(['opens']);
  expect(await doing(writing.locator('[data-opens]').filter({ hasText: 'Contractions' }))).toEqual([
    'moves',
  ]);
  await arrive(page);

  // A list shown whole. The parts are gone to with nothing slowed, and each is read before it is,
  // and all the way in: slowed, its slide would go on.
  await slow(page, false);
  await part(page, 'Jobs and reminders').click();
  await expect(employers.getByRole('listitem')).toHaveCount(5);
  await slow(page);
  await arrive(page);
  await feed.getByRole('button', { name: /^Show all/ }).click();
  await expect.poll(() => doing(employers)).toEqual(['opens']);
  expect(await doing(section('Reminders'))).toEqual(['moves']);
  await arrive(page);

  // One taken away: the rows under it close up.
  const [first, second] = [employers.locator('li').nth(0), employers.locator('li').nth(1)];
  const next = await second.innerText();
  await first.hover();
  await first.getByRole('button', { name: /^Remove/ }).click();
  await expect
    .poll(async () => {
      const row = employers.locator('li:not([aria-hidden])').first();
      return [await row.innerText(), await doing(row)];
    })
    .toEqual([next, ['moves']]);
  await arrive(page);

  await slow(page, false);
  await part(page, 'Privacy and data').click();
  await expect(sites.getByRole('button', { name: /^Show all/ })).toBeVisible();
  await slow(page);
  await arrive(page);
  await sites.getByRole('button', { name: /^Show all/ }).click();
  await expect
    .poll(() => doing(sites.getByRole('list', { name: 'Sites it came with' })))
    .toEqual(['opens']);
  expect(await doing(data)).toEqual(['moves']);
});

test('an employer added to the feed is marked where it lands, and one removed comes back at “Undo”', async ({
  page,
  context,
  extensionId,
}) => {
  await answerBoards(context, {
    'https://api.lever.co/v0/postings/practice-studio?mode=json': [
      { id: 'a', text: 'Harbour Pilot', categories: { location: 'Oslo, Norway' } },
      { id: 'b', text: 'Deck Officer', categories: { location: 'Oslo, Norway' } },
    ],
  });
  await withMotion(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'settings', {
    key: 'feedEmployers',
    value: [{ board: 'ashby', name: 'kelpline', company: 'Kelpline' }],
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  const rows = page.getByRole('list', { name: 'Employers in your feed' }).getByRole('listitem');
  const field = page.getByLabel('Add an employer');
  await expect(rows).toHaveCount(1);

  // Its board asked for longer than a press counts, it still comes in as the press's own.
  await context.route(
    'https://api.lever.co/v0/postings/practice-studio?mode=json',
    async (route) => {
      await new Promise((done) => setTimeout(done, 2500));
      await route.fallback();
    },
  );
  await slow(page);
  // The mark is on for a moment, and on a slow machine it was gone before it was looked at.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--moment-pulse', '20000ms');
  });
  await field.fill('jobs.lever.co/practice-studio');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const added = rows.filter({ hasText: 'Practice Studio' });
  await expect.poll(() => doing(rows.filter({ hasText: 'Kelpline' }))).toEqual(['moves']);
  expect(await doing(added)).toEqual(['fades']);
  await arrive(page);
  await expect(added).toHaveAttribute('data-landed', '');
  await expect(
    page.getByText('Practice Studio added. Its 2 open jobs are coming into your feed.'),
  ).toBeVisible();
  await expect(field).toBeFocused();
  await arrive(page);
  await expect(added).not.toHaveAttribute('data-landed');
  await slow(page, false);

  await added.hover();
  await added.getByRole('button', { name: /^Remove/ }).click();
  await expect(rows).toHaveText([/^Kelpline/]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(added).toHaveAttribute('data-landed', '');
  await expect(rows).toHaveText([/^Practice Studio/, /^Kelpline/]);
  await expect(added.getByRole('button', { name: /^Remove/ })).toBeFocused();
  expect(await storedSetting(page, 'feedEmployers')).toMatchObject([
    { name: 'kelpline' },
    { name: 'practice-studio' },
  ]);
});

test('no word on Settings breaks at its hyphen, at any width the dashboard takes', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const split: string[] = [];
  for (const each of PARTS) {
    await part(page, each).click();
    await expect(part(page, each)).toHaveAttribute('aria-current', 'page');
    for (const width of [2560, 1920, 1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const words = await page.evaluate(splitAtHyphens, undefined);
      split.push(...words.map((word) => `${word} at ${String(width)}px, ${each}`));
    }
  }
  expect(split).toEqual([]);
});

test('Settings opens on a band: its name, where its things stay, what the AI reads, and no ways', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const head = page.locator('header[data-surface="brand"][data-band]');
  await expect(head.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(head.getByText('your things stay on this computer.')).toBeVisible();
  const marked = head.locator('[data-size="step"]');
  await expect(marked).toHaveText('computer.');
  expect(await marked.evaluate((word) => getComputedStyle(word).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  // What does leave it is said with it, the totals only while they're on.
  const leaves = head.getByText('Your AI reads only what each task needs.');
  const counts = 'Once a day fillfree sends counts, never your name or words.';
  await expect(leaves).toContainText(counts);
  await expect(head.getByRole('link')).toHaveCount(0);
  await expect(head.getByRole('button')).toHaveCount(0);

  // The sections under it, on the panel.
  const ai = page.getByRole('region', { name: 'Your AI' });
  const [band, section] = await Promise.all([head.boundingBox(), ai.boundingBox()]);
  if (band === null || section === null) throw new Error('Not on screen');
  expect(section.y).toBeGreaterThan(band.y + band.height);
});

test('Settings is in five parts, each at its own address with a tile that says how it stands', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const headings = page.getByRole('main').locator('section > h2');
  const current = page
    .getByRole('navigation', { name: 'Parts of Settings' })
    .locator('[aria-current]');

  // Opened at the AI, which is the one thing to do while there's none.
  await expect(current).toHaveAccessibleName('Your AI Not connected yet Next');
  await expect(headings).toHaveText(['Your AI']);

  // How each stands is said before it's opened.
  await expect(part(page, 'Applying')).toHaveAccessibleName('Applying Stops before submitting');
  await expect(part(page, 'Jobs and reminders')).toHaveAccessibleName(/ All countries$/u);
  await expect(part(page, 'Privacy and data')).toHaveAccessibleName(/ Anonymous totals on$/u);

  // One part at a time, its tile following what's changed in it.
  await part(page, 'Applying').click();
  await expect(page).toHaveURL(/#\/settings\/applying$/u);
  await expect(current).toHaveAccessibleName(/^Applying /u);
  await expect(part(page, 'Applying')).toBeFocused();
  await expect(headings.first()).toHaveText('Applying for you');
  await expect(page.getByRole('region', { name: 'Your AI' })).toHaveCount(0);
  await page.getByText('Submit for me', { exact: true }).click();
  await expect(part(page, 'Applying')).toHaveAccessibleName('Applying Submits for you');

  // A reload keeps the part, and the browser's back goes to the one before.
  await page.reload();
  await expect(headings.first()).toHaveText('Applying for you');
  await part(page, 'Look and help').click();
  await expect(headings).toHaveText(['Appearance', 'Report a problem']);
  await page.goBack();
  await expect(current).toHaveAccessibleName(/^Applying /u);

  // A section's name is beside its controls, on their first line; over them in a narrower window.
  const applying = page.getByRole('region', { name: 'Applying for you' });
  const [name, control] = [
    applying.getByRole('heading'),
    applying.getByText('How far fillfree goes'),
  ];
  const box = async (shown: Locator) => {
    const found = await shown.boundingBox();
    if (found === null) throw new Error('Not on screen');
    return found;
  };
  const middle = ({ y, height }: { y: number; height: number }) => y + height / 2;
  expect((await box(control)).x).toBeGreaterThan((await box(name)).x + (await box(name)).width);
  expect(Math.abs(middle(await box(control)) - middle(await box(name)))).toBeLessThan(3);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect.poll(async () => (await box(control)).x - (await box(name)).x).toBe(0);
  expect((await box(control)).y).toBeGreaterThan((await box(name)).y + (await box(name)).height);
});

test('another part of Settings comes in from its tile’s side, and the one it opened on is still', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  const first = page.getByRole('main').locator('section > h2').first();
  const cameIn = () =>
    first.evaluate((heading) => {
      for (let holder = heading.parentElement; holder; holder = holder.parentElement) {
        const { animationName } = getComputedStyle(holder);
        if (animationName !== 'none') return animationName;
      }
      return 'still';
    });
  await expect(first).toHaveText('Job board');
  expect(await cameIn()).toBe('still');

  await part(page, 'Look and help').click();
  await expect(first).toHaveText('Appearance');
  expect(await cameIn()).toMatch(/onward/u);

  await part(page, 'Applying').click();
  await expect(first).toHaveText('Applying for you');
  expect(await cameIn()).toMatch(/back/u);

  // The browser's own way back goes the way its tile is, too.
  await page.goBack();
  await expect(first).toHaveText('Appearance');
  expect(await cameIn()).toMatch(/onward/u);
});

test('reminders are on as installed, and turned off they stay off after a reload', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  const reminders = page.getByRole('region', { name: 'Reminders' });
  const remind = reminders.getByRole('switch', { name: 'Remind me when a next step is due' });
  await expect(remind).toBeChecked();

  await reminders.getByText('Remind me when a next step is due').click();
  await expect(remind).not.toBeChecked();
  await expect.poll(() => storedSetting(page, 'remindersOn')).toBe(false);

  await page.reload();
  await expect(remind).not.toBeChecked();
});

test('anonymous totals are on as installed; turned off, what wasn’t sent goes and what was stays', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const totals = page.getByRole('region', { name: 'Anonymous totals' });
  const send = totals.getByRole('switch', { name: 'Send anonymous totals once a day' });
  const sent = totals.getByRole('list', { name: 'Sent in the last 30 days' }).getByRole('listitem');
  await expect(send).toBeChecked();
  // The page's head says they're sent, for as long as they are.
  const head = page.getByText('Your AI reads only what each task needs.');
  await expect(head).toContainText('Once a day fillfree sends counts');
  await putRecord(page, 'fillfree', 'totals', { day: '2026-12-13', counts: { offers: 1 } });
  await putRecord(page, 'fillfree', 'sentReports', {
    sentAt: Date.now() - 60 * 60 * 1000,
    report: { version: '0.1.0', browser: 'chrome', os: 'mac', counts: { interviews: 1 } },
  });
  await page.reload();
  await expect(sent).toHaveCount(1);

  await totals.getByText('Send anonymous totals once a day').click();
  await expect(send).not.toBeChecked();
  await expect(head).toHaveText('Your AI reads only what each task needs.');
  await expect.poll(() => storedSetting(page, 'totalsOn')).toBe(false);
  await expect.poll(() => readStore(page, 'fillfree', 'totals')).toEqual([]);

  await page.reload();
  await expect(send).not.toBeChecked();
  await expect(sent).toHaveCount(1);
});

test('settings lists every report sent in the last 30 days, each field as sent, and deletes older ones', async ({
  page,
  extensionId,
}) => {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const totals = page.getByRole('region', { name: 'Anonymous totals' });
  const sent = totals.getByRole('list', { name: 'Sent in the last 30 days' }).getByRole('listitem');
  await expect(
    totals.getByRole('switch', { name: 'Send anonymous totals once a day' }),
  ).toBeChecked();
  // A report a day for 31 days, each counting its own number; the oldest went 30 days and an
  // hour ago.
  const now = Date.now();
  for (let ago = 0; ago <= 30; ago += 1) {
    await putRecord(page, 'fillfree', 'sentReports', {
      sentAt: now - ago * day - hour,
      report: {
        version: '0.1.0',
        browser: 'chrome',
        os: 'mac',
        counts: { 'fills started: Greenhouse': ago + 1 },
      },
    });
  }
  await page.reload();

  await expect(sent).toHaveCount(7);
  await totals.getByRole('button', { name: 'Show all 30' }).click();
  await expect(sent).toHaveCount(30);
  await expect
    .poll(async () => ((await readStore(page, 'fillfree', 'sentReports')) as number[]).length)
    .toBe(30);
  expect(await readStore(page, 'fillfree', 'sentReports', now - 30 * day - hour)).toBeUndefined();

  // The oldest kept, sent 29 days and an hour ago, opens to each field as it went.
  const oldest = sent.last();
  await oldest.getByRole('button').click();
  await expect(oldest.getByRole('term')).toHaveText([
    'version',
    'browser',
    'os',
    'fills started: Greenhouse',
  ]);
  await expect(oldest.getByRole('definition')).toHaveText(['0.1.0', 'chrome', 'mac', '30']);
});

test('“Your AI” lists what’s connected, the one in use marked, and switches to another', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await connectAis(page, [
    {
      id: 'openrouter-free',
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 131072 },
    },
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();
  const rows = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  // With none chosen, the first is in use.
  await expect(rows).toHaveText([
    'Free AI with OpenRouterThe model heron/lark-70b:free ChangeTest itRemoveIn use',
    'OllamaThe model llama-local ChangeTest itRemoveUse this one',
  ]);

  await rows.nth(1).getByRole('button', { name: 'Use this one' }).click();
  await expect(rows.nth(1)).toContainText('In use');
  await expect(rows.first()).toContainText('Use this one');
  await expect.poll(() => storedSetting(page, 'defaultConnection')).toBe('ollama');
  // Kept: a fresh load of settings shows it still in use.
  await page.reload();
  await expect(rows.nth(1)).toContainText('In use');
});

test('“Remove” asks first, then forgets the connection, and what’s left is in use', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await connectAis(page, [
    {
      id: 'gemini',
      kind: 'gemini',
      model: 'gemini-fixture',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 100000 },
    },
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await putSetting(page, 'defaultConnection', 'gemini');
  await page.reload();
  const section = page.getByRole('region', { name: 'Your AI' });
  const rows = section.getByRole('listitem');
  await expect(rows).toHaveCount(2);

  // It asks before anything goes, saying which one and what fillfree will use instead.
  await rows.first().getByRole('button', { name: 'Remove' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove this AI?' });
  await expect(dialog).toContainText('Your Gemini key');
  await expect(dialog).toContainText('fillfree forgets it and deletes its key from this computer.');
  await expect(dialog).toContainText('fillfree will use Ollama instead.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveCount(2);
  expect(await storedSetting(page, 'aiConnections')).toHaveLength(2);

  await rows.first().getByRole('button', { name: 'Remove' }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveText(['OllamaThe model llama-local ChangeTest itRemoveIn use']);
  // Its row is gone, so the keyboard is on the section's title.
  await expect(section.getByRole('heading', { name: 'Your AI' })).toBeFocused();
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: 'ollama' }),
  ]);
  // The choice went with it, so the one that's left is in use, now and on a fresh load.
  expect(await storedSetting(page, 'defaultConnection')).toBeNull();
  await page.reload();
  await expect(rows).toHaveText(['OllamaThe model llama-local ChangeTest itRemoveIn use']);
});

test('setup’s AI step, opened from settings, has the signed-out one’s sign-in, also where another AI works', async ({
  page,
  extensionId,
}) => {
  const capabilities = { strong: true, structured: true, streaming: true, contextTokens: 8000 };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await connectAis(page, [
    { id: 'chatgpt', kind: 'chatgpt', model: 'gpt-lark', capabilities },
    { id: 'ollama', kind: 'ollama', model: 'lark-8b', capabilities },
  ]);
  await clearStore(page, 'fillfree-secrets', 'secrets');
  await page.reload();
  const rows = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await expect(rows).toContainText(['Signed out', 'In use']);
  await page.getByRole('button', { name: 'Connect another AI' }).click();
  await expect(page).toHaveURL(/\/onboarding\.html\?from=settings#\/ai$/);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Paying for ChatGPT?',
    'Ollama',
  ]);
  const card = page.getByRole('group', { name: 'Your ChatGPT plan' });
  await expect(card.getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use a different AI' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('“Connect another AI” opens setup’s AI step, which leads back to settings', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  // Someone who left setup at its practice run.
  await putSetting(page, 'onboardingStep', 'practice');
  const section = page.getByRole('region', { name: 'Your AI' });
  // With none connected, it's the one thing to do there.
  await section.getByRole('button', { name: 'Connect an AI' }).click();
  await expect(page).toHaveURL(/\/onboarding\.html\?from=settings#\/ai$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('pick your ai.');
  // The bar's way out goes back to settings, where they came from, not past setup.
  const bar = page.getByRole('banner');
  await expect(page.getByRole('button', { name: 'Skip setup' })).toHaveCount(0);
  await bar.getByRole('button', { name: 'Back to settings' }).click();
  await expect(page).toHaveURL(/\/dashboard\.html#\/settings$/);

  // With one connected, the link is under the list, and the step's way on is the way back.
  await connectAis(page, [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();
  await section.getByRole('button', { name: 'Connect another AI' }).click();
  await expect(page).toHaveURL(/\/onboarding\.html\?from=settings#\/ai$/);
  // The title says what's true; the cards under it are where another is added.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your ai is connected.');
  const back = page.getByRole('main').getByRole('button', { name: 'Back to settings' });
  await expect(back).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  await back.click();
  await expect(page).toHaveURL(/\/dashboard\.html#\/settings$/);
  await expect(section.getByRole('listitem')).toHaveCount(1);
  // Two visits to the step later, setup is still where they left it.
  expect(await storedSetting(page, 'onboardingStep')).toBe('practice');
});

test('“Test it” asks the AI one small question and says how it went, in words when it fails', async ({
  page,
  extensionId,
}) => {
  // A stand-in for Ollama on this computer, answering as its OpenAI-style endpoint does.
  let running = true;
  await page.route('http://localhost:11434/**', (route: Route) =>
    running
      ? route.fulfill({
          json: {
            model: 'llama-local',
            choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
          },
        })
      : route.abort('connectionrefused'),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await connectAis(page, [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();
  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(/It answered in (under a second|\d+\.\d seconds)\./);

  running = false;
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(
    'fillfree couldn’t reach Ollama at localhost:11434. Check that Ollama is running, then try again.',
  );
});

test('with a provider’s site taken away in the browser, “Test it” asks for it again, and says so on a no', async ({
  page,
  extensionId,
}) => {
  const reached: string[] = [];
  await page.route('http://localhost:11434/**', (route: Route) => {
    reached.push(route.request().url());
    return route.fulfill({
      json: {
        model: 'llama-local',
        choices: [{ message: { content: 'ready' }, finish_reason: 'stop' }],
      },
    });
  });
  // The browser's own question can't be answered from a test, so its answer is stood in for,
  // as it goes when the site's access was removed in the browser's settings: asked each time.
  await page.addInitScript(() => {
    const asked: string[][] = [];
    const browserSays = { yes: false };
    Object.assign(globalThis, { sitesAsked: asked, browserSays });
    const { permissions } = (
      globalThis as unknown as { chrome: { permissions: Record<string, unknown> } }
    ).chrome;
    permissions['request'] = ({ origins = [] }: { origins?: string[] }) => {
      asked.push(origins);
      return Promise.resolve(browserSays.yes);
    };
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await connectAis(page, [
    {
      id: 'ollama',
      kind: 'ollama',
      model: 'llama-local',
      baseUrl: 'http://localhost:11434/v1',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);
  await page.reload();
  const row = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');

  // A no: said plainly, with what to do, and nothing was sent.
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(
    'fillfree can’t reach Ollama yet. Your browser asks before fillfree talks to localhost. Try again, and choose Allow.',
  );
  expect(reached).toEqual([]);

  // Asked again on the next press, and with a yes the test goes out.
  await page.evaluate(() => {
    (globalThis as unknown as { browserSays: { yes: boolean } }).browserSays.yes = true;
  });
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(/It answered in (under a second|\d+\.\d seconds)\./);
  expect(reached).toHaveLength(1);
  expect(
    await page.evaluate(() => (globalThis as unknown as { sitesAsked: string[][] }).sitesAsked),
  ).toEqual([['http://localhost/*'], ['http://localhost/*']]);
});
