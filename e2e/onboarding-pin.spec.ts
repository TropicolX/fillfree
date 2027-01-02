import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { playing } from './motion';
import { putSetting, storedSetting } from './onboarding-steps';

/*
 * Onboarding's "pin it" (SPEC 4.1, step 6): where the extensions menu is, in the browser's own
 * words, and the moment fillfree is pinned, noticed with nothing to click. No test can pin to the
 * browser's own toolbar, so the browser's `action.getUserSettings()` is stood in for, pinned when
 * the test says.
 */

async function atPin(
  page: Page,
  extensionId: string,
  { pinned = false, says = true, brand = '' } = {},
) {
  await page.addInitScript(
    (given: { pinned: boolean; says: boolean; brand: string }) => {
      const state = { pinned: given.pinned };
      Object.assign(globalThis, {
        pinNow: () => {
          state.pinned = true;
        },
      });
      const { action } = (globalThis as unknown as { chrome: { action: Record<string, unknown> } })
        .chrome;
      action['getUserSettings'] = given.says
        ? () => Promise.resolve({ isOnToolbar: state.pinned })
        : undefined;
      if (given.brand !== '') {
        Object.defineProperty(navigator, 'userAgentData', {
          value: { brands: [{ brand: 'Chromium' }, { brand: given.brand }] },
        });
      }
    },
    { pinned, says, brand },
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/pin`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const steps = (page: Page) =>
  page.getByRole('list', { name: 'How to pin fillfree' }).getByRole('listitem');
/** The bar's field for this step, the fifth of its six. */
const field = (page: Page) => page.getByRole('banner').locator('[data-state]').nth(4);
/** The line that says it's waiting, for the eye and for screen readers. */
const waiting = (page: Page) => page.getByRole('status').filter({ hasText: 'Waiting' });
const finished = async (page: Page) =>
  ((await storedSetting(page, 'onboardingDone')) ?? []) as string[];

test('names where the extensions menu is, and notices the moment fillfree is pinned', async ({
  page,
  extensionId,
}) => {
  await atPin(page, extensionId);
  await expect(title(page)).toHaveText('pin it to your toolbar.');
  await expect(steps(page)).toHaveText([
    /Open Extensions, the puzzle piece in your toolbar$/,
    /Click the pin next to fillfree$/,
  ]);
  await expect(waiting(page)).toHaveText('Waiting for you to pin it');
  await expect(field(page)).toHaveAttribute('data-state', 'current');

  await page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect(page.getByRole('status').filter({ hasText: 'pinned' })).toHaveText(
    'fillfree is pinned.',
  );
  // Nothing is waited for any more, and the step's field in the bar fills.
  await expect(waiting(page)).toHaveCount(0);
  await expect(field(page)).toHaveAttribute('data-state', 'done');
  await expect(field(page)).toHaveAttribute('data-filling', '');
  await expect.poll(() => finished(page)).toContain('pin');
  await page.getByRole('button', { name: 'Try it on a practice form' }).click();
  await expect(page).toHaveURL(/#\/practice$/);
});

test('before it’s pinned, the drawing opens the extensions menu and rings what pins fillfree', async ({
  page,
  extensionId,
}) => {
  await atPin(page, extensionId);
  // Step 2: fillfree's row in the menu, and what pins it ringed.
  const menu = page.locator('[data-menu]');
  await expect(menu).toContainText('Extensions');
  await expect(menu).toContainText('fillfree');
  const control = menu.locator('[data-control]');
  await expect(control).toHaveAttribute('data-control', 'pin');
  expect(await control.evaluate((element) => getComputedStyle(element).boxShadow)).toContain(
    'rgb(43, 59, 255)',
  );
  // Pinned, the menu has done its work and goes, its room with it, and fillfree's button is in
  // the toolbar.
  await page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect(menu).toBeHidden();
  const drawing = page.locator('[aria-hidden="true"]').filter({ has: page.locator('[data-app]') });
  const toolbar = drawing.locator(':scope > *').first();
  expect((await drawing.boundingBox())?.height).toBe((await toolbar.boundingBox())?.height);
});

test('in Edge, the drawing rings the eye that shows fillfree in the toolbar', async ({
  page,
  extensionId,
}) => {
  await atPin(page, extensionId, { brand: 'Microsoft Edge' });
  await expect(page.locator('[data-menu] [data-control]')).toHaveAttribute('data-control', 'eye');
});

test('draws fillfree’s icon as the browser shows it, cobalt in dark mode too', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await atPin(page, extensionId);
  // The menu's icon, then the toolbar's button once pinned: the app icon's cobalt, not the
  // product's night logo tile, its mark as the icon files draw it, the caret ink, never cobalt.
  const background = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const fills = () =>
    page
      .locator('[data-app] svg *')
      .evaluateAll((parts) => parts.map((part) => getComputedStyle(part).fill));
  const cobalt = 'rgb(43, 59, 255)';
  expect(await background('[data-app][data-size="favicon"]')).toBe(cobalt);
  expect(await fills()).toContain('rgb(14, 15, 26)');
  expect(await fills()).not.toContain(cobalt);
  await page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });
  await expect(title(page)).toHaveText('fillfree is pinned.');
  // The toolbar's, in fillfree's button: the menu row's icon, as a browser shows it in both.
  expect(await background('[class*="_slot_"] [data-app]')).toBe(cobalt);
  expect(await fills()).toContain('rgb(14, 15, 26)');
  expect(await fills()).not.toContain(cobalt);
  // The product's own logo tile is the night cobalt in dark mode.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--logo-tile').trim(),
    ),
  ).toBe('#1824bf');
});

test('in dark mode, the drawing’s address bar is darker than its window, and its open menu lighter', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await atPin(page, extensionId);
  // How light each part is drawn: the toolbar, its address bar, and the menu open over the page. A
  // shadow barely shows on dark, so lighter is what lifts.
  const light = await page.locator('[data-menu]').evaluate((menu) => {
    const lightness = (element: Element) => {
      const [r = 0, g = 0, b = 0] = (getComputedStyle(element).backgroundColor.match(/\d+/g) ?? [])
        .slice(0, 3)
        .map((each) => Number(each) / 255)
        .map((each) => (each <= 0.04045 ? each / 12.92 : ((each + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const drawing = menu.closest('[aria-hidden="true"]');
    // The toolbar's frame, and in it the toolbar, its address bar first.
    const frame = drawing?.firstElementChild;
    const strip = frame?.firstElementChild?.firstElementChild;
    if (frame == null || strip == null) throw new Error('No drawing.');
    return {
      window: lightness(frame),
      strip: lightness(strip),
      menu: lightness(menu),
    };
  });
  expect(light.strip).toBeLessThan(light.window);
  expect(light.menu).toBeGreaterThan(light.window);
});

test('says so at once when fillfree is pinned already, and Enter goes on', async ({
  page,
  extensionId,
}) => {
  await atPin(page, extensionId, { pinned: true });
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect.poll(() => finished(page)).toContain('pin');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/practice$/);
});

test('going on without pinning leaves the step for later', async ({ page, extensionId }) => {
  await atPin(page, extensionId);
  await page.getByRole('button', { name: 'Go on without pinning' }).click();
  await expect(page).toHaveURL(/#\/practice$/);
  expect(await finished(page)).not.toContain('pin');
});

test("where the browser can't say, continue finishes the step", async ({ page, extensionId }) => {
  await atPin(page, extensionId, { says: false });
  await expect(title(page)).toHaveText('pin it to your toolbar.');
  await expect(
    page.getByText('Continue once it’s pinned. This browser doesn’t say when.'),
  ).toBeVisible();
  // It can't wait for what it will never hear.
  await expect(waiting(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/practice$/);
  await expect.poll(() => finished(page)).toContain('pin');
});

test('in Edge, says what Edge calls it: Show in toolbar', async ({ page, extensionId }) => {
  await atPin(page, extensionId, { brand: 'Microsoft Edge' });
  await expect(steps(page)).toHaveText([
    /Open Extensions, the puzzle piece in your toolbar$/,
    /Click “Show in toolbar”, the eye next to fillfree$/,
  ]);
});

const pinNow = (page: Page) =>
  page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });

test('waiting, it rings what to click, and no more once it’s pinned', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atPin(page, extensionId);
  // DESIGN 5.4: a ring goes out from the control three times.
  expect(await playing(page, '_beckon_')).toBe(1);
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');
  expect(await playing(page, '_beckon_')).toBe(0);
});

test('pinned while the step is open, the medium moment plays', async ({ page, extensionId }) => {
  await withMotion(page);
  await atPin(page, extensionId);
  expect(await playing(page, '_travel|_pulse_|_pop_|_draw_|sweep')).toBe(0);
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');

  // SPEC 4.1: fillfree's icon travels from the menu into the toolbar (DESIGN 5.4, rising and going
  // across) and a ring pulses from it, the key word gets the highlighter, the step's field fills,
  // and the checks pop: the button's, and each step's.
  expect(await playing(page, '_travel-up_')).toBe(1);
  expect(await playing(page, '_travel-across_')).toBe(1);
  expect(await playing(page, '_pulse_')).toBe(1);
  expect(await playing(page, 'highlight-sweep')).toBe(1);
  expect(await playing(page, '_fills_')).toBe(1);
  expect(await playing(page, '_pop_')).toBe(3);
});

/** Holds the moment's animations `ms` after they began; the screen's own entrance stays done. */
const momentAt = (page: Page, ms: number) =>
  page.evaluate((time) => {
    const moment = /_travel|_arrives_|_pulse_|_pop_|sweep|inked|ahead|_fill_/;
    for (const animation of document.getAnimations()) {
      if (!(animation instanceof CSSAnimation) || !moment.test(animation.animationName)) continue;
      animation.pause();
      animation.currentTime = time;
    }
  }, ms);

const opacityOf = (locator: Locator) =>
  locator.evaluate((element) => Number(getComputedStyle(element).opacity));

test('pinned, the drawing shows it first, and only once it has does anything say so', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atPin(page, extensionId);
  // When fillfree's icon first sets off in the drawing, and when each thing first says it's
  // pinned: the title, the steps' checks, the step's field in the bar, the way on.
  interface Marks {
    icon?: number;
    title?: number;
    checks?: number;
    bar?: number;
    button?: number;
  }
  await page.evaluate(() => {
    const marks: Marks = {};
    Object.assign(globalThis, { marks });
    const mark = (key: keyof Marks, seen: boolean) => {
      if (marks[key] === undefined && seen) marks[key] = performance.now();
    };
    new MutationObserver(() => {
      mark('icon', document.querySelector('[class*="_traveller_"]') !== null);
      mark('title', document.querySelector('h1')?.textContent === 'fillfree is pinned.');
      mark('checks', document.querySelector('ol [class*="_disc_"]') !== null);
      mark('bar', document.querySelector('header [data-filling]') !== null);
      mark(
        'button',
        [...document.querySelectorAll('button')].some(
          (button) => button.textContent === 'Try it on a practice form',
        ),
      );
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['data-filling'],
    });
  });
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect(page.getByRole('button', { name: 'Try it on a practice form' })).toBeVisible();
  const marks = await page.evaluate(() => (globalThis as unknown as { marks: Marks }).marks);
  // The icon travels to its place (600ms) and the menu's room closes (320ms); then the rest
  // together (DESIGN 5.4, "Pin it").
  const said = marks.title ?? Number.NaN;
  expect(said - (marks.icon ?? Number.NaN)).toBeGreaterThanOrEqual(880);
  for (const then of [marks.checks, marks.bar, marks.button]) {
    expect(Math.abs((then ?? Number.NaN) - said)).toBeLessThan(50);
  }
});

test('pinned again after an earlier visit’s pin, the step’s field stays done throughout', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atPin(page, extensionId);
  // Pinned on an earlier visit, then unpinned: the step is done, but the toolbar has no fillfree.
  await putSetting(page, 'onboardingDone', ['pin']);
  await page.reload();
  await expect(title(page)).toHaveText('pin it to your toolbar.');
  const drawn = await field(page).getAttribute('data-state');
  await page.evaluate((state) => {
    const said = { changed: false };
    Object.assign(globalThis, { said });
    new MutationObserver(() => {
      const now = document.querySelectorAll('header [data-state]')[4];
      if (now?.getAttribute('data-state') !== state || now.hasAttribute('data-filling')) {
        said.changed = true;
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ['data-state', 'data-filling'],
    });
  }, drawn);
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect(page.getByRole('button', { name: 'Try it on a practice form' })).toBeVisible();
  // Only the pin that finishes the step waits for the drawing; this one finished nothing.
  expect(
    await page.evaluate(
      () => (globalThis as unknown as { said: { changed: boolean } }).said.changed,
    ),
  ).toBe(false);
});

test('pinned, it pays off within 300 ms, each step’s number turning to its check in place', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atPin(page, extensionId);
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');
  const travelling = page.locator('[class*="_traveller_"] [data-app]');
  const checks = page
    .getByRole('list', { name: 'How to pin fillfree' })
    .locator('[class*="_pop_"]');
  await expect(checks).toHaveCount(2);

  // As it starts, each step still shows its number, under where its check comes: never nothing.
  await momentAt(page, 0);
  await expect(steps(page)).toHaveText([/^1/, /^2/]);
  for (const check of await checks.all()) expect(await opacityOf(check)).toBe(0);
  const from = await travelling.boundingBox();
  // fillfree's icon is on its way into the toolbar by 150 ms, lifted well out of the menu's row.
  await momentAt(page, 150);
  const lifted = await travelling.boundingBox();
  expect((from?.y ?? 0) - (lifted?.y ?? 0)).toBeGreaterThan(20);
  // By 300 ms, both checks are in.
  await momentAt(page, 300);
  for (const check of await checks.all()) {
    expect(await opacityOf(check)).toBeGreaterThanOrEqual(0.75);
  }
  // Then the title's highlighter, most of the way across "pinned." 300 ms after it sets off.
  await momentAt(page, 600);
  const highlight = await title(page)
    .locator('[data-sweep]')
    .evaluate((word) => new DOMMatrix(getComputedStyle(word, '::before').transform).a);
  expect(highlight).toBeGreaterThanOrEqual(0.5);
});

test('pinned already as the step opens, it says so with no moment', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atPin(page, extensionId, { pinned: true });
  await expect(title(page)).toHaveText('fillfree is pinned.');
  expect(await playing(page, '_drop_|_pulse_|_pop_|_draw_|sweep')).toBe(0);
});

test('with reduced motion the pin lands at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await atPin(page, extensionId);
  expect(await playing(page, '_beckon_')).toBe(0);
  await pinNow(page);
  await expect(title(page)).toHaveText('fillfree is pinned.');
  await expect(page.getByRole('button', { name: 'Try it on a practice form' })).toBeVisible();
  expect(await playing(page, '_drop_|_pulse_|_pop_|_draw_|sweep')).toBe(0);
});
