import type { Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';
import { readStore } from './storage';

/*
 * Fixing a doubt in place on "check your profile" (SPEC 4.1, step 3): "fix" opens the fields it's
 * fixed with, holding what fillfree read; "done" keeps them and the doubt goes; Escape leaves it.
 */

const DOUBTS = [
  { field: 'contact.fullName', reason: 'Changed from all capitals' },
  {
    field: 'experience.experience-1.title',
    reason: 'Check which is the role and which the company',
  },
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
];

/** Alex Rivera's resume read, with `doubts` as fillfree's, then the profile step. */
async function checkProfile(page: Page, extensionId: string, doubts = DOUBTS) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  await putSetting(page, 'resumeImport', { ...summary, unsure: doubts });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  return summary['profileId'] as string;
}

const fixes = (page: Page) => page.getByRole('button', { name: 'Fix', exact: true });
const read = (page: Page) => page.getByRole('region', { name: 'What fillfree read' });

test('fixes a doubt in place: "done" keeps it, the doubt goes, and focus moves on', async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);
  await expect(fixes(page)).toHaveCount(3);

  await fixes(page).nth(1).click();
  const role = page.getByLabel('Role');
  await expect(role).toBeFocused();
  await expect(role).toHaveValue('Product Designer');
  await expect(page.getByLabel('Company')).toHaveValue('Tessel');
  await role.fill('Senior Product Designer');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');
  await expect(fixes(page)).toHaveCount(2);
  await expect(fixes(page).first()).toBeFocused();
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{}, { title: 'Senior Product Designer', company: 'Tessel' }],
  });
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({
    unsure: [DOUBTS[0], DOUBTS[2]],
  });

  // The dates: what was read, a date fillfree can't read said on its field, and a role still
  // going has no end.
  await fixes(page).nth(1).click();
  // The fix puts focus in its first field a frame after it opens; typing waits for that, or it
  // could land there instead.
  await expect(page.getByLabel('From')).toBeFocused();
  await expect(page.getByLabel('From')).toHaveValue('2017');
  const to = page.getByLabel('To');
  await expect(to).toHaveValue('2021');
  await to.fill('summer 2021');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByText('Write a year, like 2019, or a month and year, like Apr 2019.'),
  ).toBeVisible();
  await expect(to).toBeFocused();
  // From the keyboard, ticking the box leaves focus on it.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const still = page.getByRole('checkbox', { name: 'I still work here' });
  await expect(still).toBeFocused();
  await page.keyboard.press('Space');
  await expect(still).toBeFocused();
  await expect(to).toBeDisabled();
  await expect(
    page.getByText('Write a year, like 2019, or a month and year, like Apr 2019.'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check this 1.');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{}, { start: '2017', end: null, current: true }],
  });
  await expect(read(page)).toContainText('Senior Product Designer, Tessel·2017 to now');

  // The last fix sends focus to "looks right".
  await fixes(page).click();
  await expect(page.getByLabel('Name')).toHaveValue('Alex Rivera');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Looks right' })).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
});

test('Escape leaves a doubt as it was, and focus goes back to its "fix"', async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);

  await fixes(page).first().click();
  await page.getByLabel('Name').fill('Someone Else');
  await page.keyboard.press('Escape');

  await expect(page.getByLabel('Name')).toHaveCount(0);
  await expect(fixes(page).first()).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 3.');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    contact: { fullName: 'Alex Rivera' },
  });
});

test("says so when a fix can't be saved, and keeps what the person wrote", async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);
  await fixes(page).first().click();
  await page.getByLabel('Name').fill('Alex Q. Rivera');
  // The profile goes while the fix is open, as a restore in another tab would take it.
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const removing = db
            .transaction('profiles', 'readwrite')
            .objectStore('profiles')
            .delete(id);
          removing.onsuccess = () => {
            db.close();
            resolve();
          };
        };
      }),
    profileId,
  );

  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'fillfree couldn’t save that to your profile. Try again.',
  );
  await expect(page.getByRole('link', { name: 'Report it' }).locator('..')).toHaveText(
    'Code E127 · Report it',
  );
  await expect(page.getByLabel('Name')).toHaveValue('Alex Q. Rivera');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 3.');
});

test("removes skills the AI filled in that aren't the person's, from the keyboard or with the pointer", async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId, [
    { field: 'skills', reason: 'Your AI filled this in' },
  ]);

  await fixes(page).click();
  // The first skill has focus, and Delete takes it away.
  const figma = page.getByRole('row', { name: 'Figma' });
  await expect(figma).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(figma).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove user research' }).click();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await expect(read(page)).toContainText('Skills · 2');
  await expect(read(page)).toContainText('Fixed');
  expect(
    (
      (await readStore(page, 'fillfree', 'profiles', profileId)) as { skills: { name: string }[] }
    ).skills.map(({ name }) => name),
  ).toEqual(['prototyping', 'design systems']);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: [] });
});

/** The animations on the page whose names match `pattern`, as CSS modules name them. */
const playing = (page: Page, pattern: string) =>
  page.evaluate(
    (source) =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation instanceof CSSAnimation && new RegExp(source).test(animation.animationName),
        ).length,
    pattern,
  );

test('a fix lands with the small moment: the highlight wipes away and the check pops', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await checkProfile(page, extensionId);
  await fixes(page).first().click();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');
  await expect(read(page).getByText('Fixed', { exact: true })).toBeVisible();
  expect(await playing(page, 'cleared-wipe')).toBe(1);
  expect(await playing(page, '_pop_')).toBe(1);
});

test('the title’s count turns as the highlight finishes wiping, not before', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await checkProfile(page, extensionId);
  await fixes(page).first().click();
  // The page's timers held, so the old count isn't taken off the page (800 ms after the fix) while
  // the moment is read, however slowly the checks run; its animations are held
  // below, a frame at a time.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.getByRole('button', { name: 'Done' }).click();
  // Its name is the new count at once; what's seen turns over with the wipe (420 ms).
  const title = page.getByRole('heading', { level: 1, name: 'check these 2.' });
  await expect(title).toBeVisible();
  const hold = (ms: number) =>
    page.evaluate((time) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = time;
      }
    }, ms);
  const opacity = (words: string) =>
    title
      .getByText(words, { exact: true })
      .evaluate((element) => Number(getComputedStyle(element).opacity));
  // 300 ms in, what was fixed is still being wiped, and the old count still stands.
  await hold(300);
  expect(await opacity('3.')).toBeGreaterThanOrEqual(0.75);
  expect(await opacity('2.')).toBeLessThanOrEqual(0.25);
  // Once the wipe is done, the new count is in.
  await hold(750);
  expect(await opacity('3.')).toBeLessThanOrEqual(0.25);
  expect(await opacity('2.')).toBeGreaterThanOrEqual(0.75);
});

test('a fix pays off by 300 ms, and leaves its line spaced as any other', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await checkProfile(page, extensionId);
  await fixes(page).first().click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');

  // The moment held at 300 ms: "Fixed" and its check are in.
  const moment = /cleared|_pop_|_in_/;
  await page.evaluate((source) => {
    for (const animation of document.getAnimations()) {
      if (!(animation instanceof CSSAnimation) || !new RegExp(source).test(animation.animationName))
        continue;
      animation.pause();
      animation.currentTime = 300;
    }
  }, moment.source);
  const fixed = read(page).getByText('Fixed', { exact: true });
  for (const part of [fixed, fixed.locator('xpath=preceding-sibling::*[1]')]) {
    expect(
      await part.evaluate((element) => Number(getComputedStyle(element).opacity)),
    ).toBeGreaterThanOrEqual(0.75);
  }

  // Once it's done, the name sits as close to the dot after it as the email does to its own: no
  // room is left from its highlight, as a double space.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.finish();
  });
  const gaps = await read(page).evaluate((region) => {
    const after = (words: string) => {
      const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
      let end: number | undefined;
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (end === undefined && node.textContent === words)
          end = range.getBoundingClientRect().right;
        else if (end !== undefined && node.textContent === '·')
          return range.getBoundingClientRect().left - end;
      }
      return Number.NaN;
    };
    return [after('Alex Rivera'), after('alex.rivera@example.com')];
  });
  expect(Math.abs((gaps[0] ?? 0) - (gaps[1] ?? 0))).toBeLessThanOrEqual(1);
});

test('with reduced motion a fix lands at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await checkProfile(page, extensionId);
  await fixes(page).first().click();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');
  await expect(read(page).getByText('Fixed', { exact: true })).toBeVisible();
  expect(await playing(page, 'cleared|_pop_|_out_|_in_')).toBe(0);
});

test('a fix lands once: its line drawn again, as when a fix beside it closes, shows it still', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await checkProfile(page, extensionId);
  // The role's title is fixed, then its dates are opened and left as they were.
  await fixes(page).nth(1).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');
  await fixes(page).nth(1).click();
  await expect(page.getByLabel('From')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(fixes(page).nth(1)).toBeFocused();

  await expect(read(page).getByText('Fixed', { exact: true })).toBeVisible();
  expect(await playing(page, 'cleared-wipe|_pop_')).toBe(0);
});

test('a date the check turned back can be put right and kept', async ({ page, extensionId }) => {
  const profileId = await checkProfile(page, extensionId, [
    { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  ]);

  await fixes(page).click();
  await expect(page.getByLabel('From')).toBeFocused();
  const to = page.getByLabel('To');
  await to.fill('summer 2021');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByText('Write a year, like 2019, or a month and year, like Apr 2019.'),
  ).toBeVisible();

  await to.fill('Jun 2021');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{}, { end: '2021-06' }],
  });
});
