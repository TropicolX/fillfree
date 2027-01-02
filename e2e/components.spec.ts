import { expect, test } from './fixtures';
import { contrast, openGallery, pressed } from './gallery';

const ENABLED = [
  'Stop',
  'Edit answer',
  'Skip for now',
  'Continue with ChatGPT',
  'Continue with Claude',
  'Review before submit',
  'Yes',
  'No',
  'Yes, I will require sponsorship',
  'No, I will not require sponsorship',
  'I prefer not to say',
  'Connect your plan',
  'Use a Gemini key',
  'browse jobs',
  'Try again',
  'Clear the search',
  'Keep this story',
  'Keep this answer',
  'Keep it for later',
  'Save an answer',
  'Review the answers',
  'Job actions',
  'Copy answer',
  'Save this job',
  'Delete the note',
  'Right away',
  'In two weeks',
  'In a month',
  'Pick a date',
  'start applying',
  'restore a backup',
];
/** Buttons on a brand ground, whose focus ring is the brand's. */
const ON_BRAND = new Set(['start applying', 'restore a backup']);
const DISABLED = ['Nothing to undo', 'Submitting'];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`pill buttons, ${theme}`, () => {
    test('are named buttons at least 44px tall, with AA text', async ({ page, extensionId }) => {
      await openGallery(page, extensionId, theme);
      for (const name of [...ENABLED, ...DISABLED]) {
        const button = page.getByRole('button', { name, exact: true });
        expect((await button.boundingBox())?.height, name).toBeGreaterThanOrEqual(44);
      }
      for (const name of ENABLED) {
        const { color, background } = await page
          .getByRole('button', { name, exact: true })
          .evaluate((element) => {
            // The colour behind the text: the button's own fill, or, for a link button with none,
            // the first fill behind it.
            const fillOf = (node: Element | null): string => {
              if (node === null) return 'rgb(255, 255, 255)';
              const fill = getComputedStyle(node).backgroundColor;
              return fill === 'rgba(0, 0, 0, 0)' || fill === 'transparent'
                ? fillOf(node.parentElement)
                : fill;
            };
            return { color: getComputedStyle(element).color, background: fillOf(element) };
          });
        expect(
          contrast(color, background),
          `${name}: ${color} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    test('take keyboard focus in order, skip disabled ones and show a 2px ring, links their words highlighted', async ({
      page,
      extensionId,
    }) => {
      await openGallery(page, extensionId, theme);
      const onBrand = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--focus-on-brand').trim(),
      );
      // Tab through the page, checking every button it lands on; the fields between are skipped.
      const reached: string[] = [];
      for (let presses = 0; presses < 60 && reached.length < ENABLED.length; presses++) {
        await page.keyboard.press('Tab');
        const ring = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement;
          // A link button shows focus on its words, highlighted, and its own ring has no colour.
          const words = element.querySelector(':scope > [data-words]');
          const style = getComputedStyle(element);
          return {
            link:
              words === null
                ? undefined
                : {
                    ring: style.outlineColor,
                    fill: getComputedStyle(words).backgroundColor,
                    ink: getComputedStyle(words).color,
                  },
            // A select's trigger is a field, tested with the fields, not a pill button.
            tag: element.getAttribute('aria-haspopup') === 'listbox' ? 'FIELD' : element.tagName,
            // Its name as screen readers have it: a pill answer's number is hidden from them.
            name: (function spoken(node: Node): string {
              return [...node.childNodes]
                .map((child) =>
                  child instanceof Element
                    ? child.getAttribute('aria-hidden') === 'true'
                      ? ''
                      : spoken(child)
                    : (child.textContent ?? ''),
                )
                .join('');
            })(element).trim(),
            outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineOffset}`,
            colour: style.outlineColor,
            // Its ground's own: white paper keeps the light one in dark.
            ground: style.getPropertyValue('--focus').trim(),
          };
        });
        if (ring.tag !== 'BUTTON') continue;
        reached.push(ring.name);
        if (ring.link !== undefined) {
          expect(ring.link, ring.name).toEqual({
            ring: 'rgba(0, 0, 0, 0)',
            fill: 'rgb(255, 228, 92)',
            ink: 'rgb(14, 15, 26)',
          });
          continue;
        }
        expect(ring.outline, ring.name).toBe('solid 2px 2px');
        const expected = ON_BRAND.has(ring.name) ? onBrand : ring.ground;
        expect(
          await page.evaluate((hex) => {
            const probe = document.createElement('i');
            probe.style.color = hex;
            document.body.append(probe);
            const rgb = getComputedStyle(probe).color;
            probe.remove();
            return rgb;
          }, expected),
          ring.name,
        ).toBe(ring.colour);
      }
      expect(reached).toEqual(ENABLED);
    });

    test('run their action on click, Enter and Space, and not when disabled', async ({
      page,
      extensionId,
    }) => {
      await openGallery(page, extensionId, theme);
      const status = pressed(page);

      await page.getByRole('button', { name: 'Edit answer' }).click();
      await expect(status).toHaveText('pressed: secondary');
      await page.getByRole('button', { name: 'Stop' }).focus();
      await page.keyboard.press('Enter');
      await expect(status).toHaveText('pressed: stop');
      await page.getByRole('button', { name: 'Review before submit' }).focus();
      await page.keyboard.press('Space');
      await expect(status).toHaveText('pressed: primary');

      await page.getByRole('button', { name: 'Submitting' }).click({ force: true });
      await expect(status).toHaveText('pressed: primary');
      await expect(page.getByRole('button', { name: 'Submitting' })).toBeDisabled();
    });
  });
}

const MARK = {
  light: { caret: 'rgb(14, 15, 26)', tile: 'rgb(43, 59, 255)' },
  dark: { caret: 'rgb(14, 15, 26)', tile: 'rgb(24, 36, 191)' },
};

for (const theme of ['light', 'dark'] as const) {
  test(`"Continue with ChatGPT" is OpenAI's button, in its colours, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const button = page.getByRole('button', { name: 'Continue with ChatGPT', exact: true });

    // OpenAI asks for the attribute, without a value, to verify the integration.
    await expect(button).toHaveAttribute('data-oai-siwc-button', '');
    await expect(button.locator('svg[aria-hidden="true"] path')).toHaveCount(1);
    const fill = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(fill).toBe(theme === 'light' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
  });

  test(`"Continue with Claude" is the same beside it, its mark in its own orange, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const button = page.getByRole('button', { name: 'Continue with Claude', exact: true });
    const fill = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(fill).toBe(theme === 'light' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
    const mark = button.locator('svg[aria-hidden="true"]');
    await expect(mark).toHaveCSS('color', 'rgb(217, 119, 87)');
  });

  test(`the logo and the highlighter, ${theme}`, async ({ page, extensionId }) => {
    await openGallery(page, extensionId, theme);
    const marks = page.locator('svg[viewBox="0 0 40 40"]');

    // Both logos read as "fillfree", and their marks stay out of the accessibility tree.
    await expect(page.getByText('fillfree', { exact: true })).toHaveCount(2);
    await expect(marks).toHaveCount(2);
    for (const mark of await marks.all()) await expect(mark).toHaveAttribute('aria-hidden', 'true');

    // The caret and the tile follow the theme, as in the reference's panel header.
    const caret = marks.first().locator('rect').nth(2);
    expect(await caret.evaluate((rect) => getComputedStyle(rect).fill)).toBe(MARK[theme].caret);
    const tile = marks.first().locator('..');
    expect(await tile.evaluate((span) => getComputedStyle(span).backgroundColor)).toBe(
      MARK[theme].tile,
    );
    // Its wordmark is set as the reference sets it: Bricolage 800 at 21px, with normal leading.
    const wordmark = await tile.locator('..').evaluate((lockup) => {
      const style = getComputedStyle(lockup);
      return `${style.fontWeight} ${style.fontSize} ${style.lineHeight}`;
    });
    expect(wordmark).toBe('800 21px normal');

    const word = page
      .getByRole('region', { name: 'On the brand ground' })
      .getByText('again.', { exact: true });
    const { color, background } = await word.evaluate((element) => {
      const style = getComputedStyle(element);
      return { color: style.color, background: style.backgroundColor };
    });
    expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
  });
}
