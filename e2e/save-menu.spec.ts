import { expect, test } from './fixtures';
import { GREENHOUSE, openStandIn } from './sites';

/*
 * The reader the page menu's "Save this job to fillfree" puts in a page, as the built extension
 * ships it: put there by the browser's scripting, as the background does at the press, on
 * Greenhouse's stand-in, served under its real hostname so nothing reaches the real board. A
 * test can't press a browser's own menu; the press itself is tested in
 * `src/background/save-menu.test.ts`.
 */

test('the page menu has its item once fillfree is installed', async ({ serviceWorker }) => {
  // Changing an item that isn't there fails: so a change to nothing says it's there.
  await expect
    .poll(() =>
      serviceWorker.evaluate(() =>
        chrome.contextMenus.update('fillfree-save-job', {}).then(
          () => 'there',
          (error: unknown) => String(error),
        ),
      ),
    )
    .toBe('there');
});

test('the page menu’s reader gives back the job on the page it’s put in, and adds nothing', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);
  const before = await page.content();

  const read = await serviceWorker.evaluate(async (pattern) => {
    const [tab] = await chrome.tabs.query({ url: pattern });
    if (tab?.id === undefined) throw new Error(`No tab is open at ${pattern}.`);
    const [done] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      files: ['/job-reader.js'],
    });
    return done?.result;
  }, `${GREENHOUSE.origin}/*`);

  expect(read).toMatchObject({
    job: { title: 'Harbour Pilot', from: 'page' },
    address: GREENHOUSE.address,
  });
  expect(await page.content()).toBe(before);
});
