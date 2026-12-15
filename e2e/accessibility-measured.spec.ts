import { violations } from './accessibility';
import { expect, test } from './fixtures';

/*
 * The contrast axe can't tell, as the suite measures it (`violations`): on a plain ground, by the
 * text's colours, as WCAG measures it; where the ground is drawn some other way, from the pixels.
 * Each page is made up here, its colours chosen either side of 4.5:1.
 */

/** A two-line caption in a footer pinned over rows, so its lines lie over different rows. */
const pinned = (colour: string) => `<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #fff; }
  .row { height: 9px; font-size: 8px; color: #111; }
  footer { position: sticky; bottom: 0; padding: 8px; background: #fff; }
  .caption { width: 140px; margin: 0; color: ${colour}; font-size: 10px; font-weight: 300; }
</style>
<main>
  ${Array.from({ length: 120 }, (_, at) => `<div class="row">row ${String(at)}</div>`).join('')}
  <footer><p class="caption">It fills what it knows, and stops before it submits.</p></footer>
</main>`;

test('a small caption pinned over a list, its colours 4.54:1 on its plain ground, passes by its colours', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.setContent(pinned('#767676'));
  expect(await violations(page)).toEqual([]);
});

test('the same caption at 3.03:1 is still caught', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.setContent(pinned('#949494'));
  expect(await violations(page)).toEqual([
    expect.stringMatching(/^color-contrast.*3\.03:1 on rgb\(255, 255, 255\), needs 4\.5:1$/u),
  ]);
});

test('text on a ground a pseudo-element draws is still measured from its pixels, and caught', async ({
  page,
}) => {
  await page.setContent(`<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #fff; }
  .card { position: relative; width: 200px; padding: 16px; }
  .card::before { content: ''; position: absolute; inset: 0; z-index: -1; background: #bbb; }
  .card p { margin: 0; color: #888; font-size: 16px; }
</style>
<div class="card"><p>Ground drawn by its card.</p></div>`);
  expect(await violations(page)).toEqual([expect.stringMatching(/^color-contrast/u)]);
});
