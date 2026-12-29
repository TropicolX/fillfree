import { violations } from './accessibility';
import { expect, test } from './fixtures';

/*
 * The contrast axe can't tell, as the suite measures it (`violations`): on a plain ground, by the
 * text's colours, as WCAG measures it; where the ground is drawn some other way, from the pixels.
 * Each page is made up here, its colours chosen either side of 4.5:1.
 */

/**
 * A two-line caption in a footer pinned over rows, so its lines lie over different rows and axe
 * can't tell its contrast; with more style, or other words, where a case needs them.
 */
const pinned = (
  colour: string,
  more = '',
  words = 'It fills what it knows, and stops before it submits.',
) => `<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #fff; }
  .row { height: 9px; }
  footer { position: sticky; bottom: 0; padding: 8px; background: #fff; }
  .caption { width: 140px; margin: 0; color: ${colour}; font-size: 10px; font-weight: 300; }
  ${more}
</style>
<main>
  ${'<div class="row"></div>'.repeat(120)}
  <footer><p class="caption">${words}</p></footer>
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

/** A page of one card's words, in the colours and styles given. */
const card = (style: string, more = '') => `<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #fff; }
  .card { position: relative; width: 240px; padding: 16px; background: #fff; }
  .card p { margin: 0; font-size: 16px; }
  ${style}
</style>
<section><div class="card"><p>Words on the card.</p>${more}</div></section>`;

test('text on a ground that takes no clicks is held to that ground, not the one under it', async ({
  page,
}) => {
  // Dark on white, but 2.2:1 on its own grey, which takes no clicks; a clear layer over it, also
  // taking none, is what leaves axe unable to tell.
  await page.setContent(
    card(
      `.card { background: #888; pointer-events: none; } .card p { color: #555; }
      .over { position: absolute; inset: 0; pointer-events: none; }`,
      '<div class="over"></div>',
    ),
  );
  expect(await violations(page)).toEqual([expect.stringMatching(/^color-contrast/u)]);
});

test('text under a see-through layer that takes no clicks is still measured as it’s drawn, and caught', async ({
  page,
}) => {
  await page.setContent(
    card(
      `.card p { color: #333; }
      .fade { position: absolute; inset: 0; background: rgb(255 255 255 / 75%); pointer-events: none; }`,
      '<div class="fade"></div>',
    ),
  );
  expect(await violations(page)).toEqual([expect.stringMatching(/^color-contrast/u)]);
});

test('text faded with its ground, by what holds them both, is still measured as it’s drawn, and caught', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.setContent(pinned('#333', 'body { background: #000; } main { opacity: 0.4; }'));
  expect(await violations(page)).toEqual([expect.stringMatching(/^color-contrast/u)]);
});

test('text under a see-through layer drawn by what holds its ground is still measured as it’s drawn, and caught', async ({
  page,
}) => {
  await page.setContent(
    card(
      `.card p { color: #333; }
      section { position: relative; }
      section::after { content: ''; position: absolute; inset: 0; background: rgb(255 255 255 / 75%); }`,
    ),
  );
  expect(await violations(page)).toEqual([expect.stringMatching(/^color-contrast/u)]);
});

test('a caption under a see-through layer drawn by a part of its own is still measured as it’s drawn, and caught', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.setContent(
    pinned(
      '#333',
      `.caption { position: relative; }
      .caption b { font-weight: inherit; }
      .caption b::after { content: ''; position: absolute; inset: 0; background: rgb(255 255 255 / 75%); }`,
      'It fills what it <b>knows</b>, and stops before it submits.',
    ),
  );
  expect(await violations(page)).toEqual([
    expect.stringMatching(/^color-contrast \(measured\): p /u),
    expect.stringMatching(/^color-contrast \(measured\): b /u),
  ]);
});

test('text a layer leaves as the end comes into sight is measured once it has gone, not on its way', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 400 });
  // Twenty rows over a footer pinned to the bottom, and a see-through layer above the footer that
  // leaves, over a second, once the scroll reaches the end: as the side panel's footer fades what
  // runs on under it. The seventeenth row is under the layer at rest, and still is at the end.
  await page.setContent(`<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #fff; }
  .row { height: 20px; margin: 0; color: #333; font-size: 14px; }
  footer { position: sticky; bottom: 0; height: 40px; background: #fff; }
  .layer {
    position: absolute; bottom: 100%; left: 0; right: 0; height: 80px;
    background: rgb(255 255 255 / 90%); pointer-events: none; transition: opacity 1s;
  }
  .end .layer { opacity: 0; }
</style>
<main>
  ${'<p class="row"></p>'.repeat(16)}
  <p class="row">Under the layer</p>
  ${'<p class="row"></p>'.repeat(3)}
  <footer><span class="layer"></span></footer>
</main>
<script>
  addEventListener('scroll', () => {
    const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 1;
    document.querySelector('footer').classList.toggle('end', end);
  });
</script>`);
  expect(await violations(page)).toEqual([]);
});

/** A single letter on a small rounded ground, swept in from its left behind it, on a dark card. */
const chip = (colour: string) => `<!doctype html>
<html lang="en">
<title>Made up</title>
<style>
  body { margin: 0; font-family: sans-serif; background: #0b0f2a; }
  p { margin: 40.3px; color: #fff; font-size: 17px; }
  b {
    position: relative; z-index: 0; padding: 2px 8px 3px; border-radius: 6px;
    color: ${colour}; font-weight: 400;
  }
  b::before {
    position: absolute; z-index: -1; inset: 0; border-radius: inherit; background: #ffe500;
    content: ''; transform-origin: left center; animation: sweep 0.1s both;
  }
  @keyframes sweep { from { transform: scaleX(0); } }
</style>
<p>Documents <b>1</b></p>`;

test('a letter on a rounded highlight is measured where it is, not at the highlight’s corners', async ({
  page,
}) => {
  await page.setContent(chip('#111'));
  expect(await violations(page)).toEqual([]);
  await page.setContent(chip('#b8a500'));
  expect(await violations(page)).toEqual([
    expect.stringMatching(/^color-contrast \(measured\): b .* on rgb\(255, 229, 0\)/u),
  ]);
});
