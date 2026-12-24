import { expect, test } from './fixtures';
import { GREENHOUSE, openStandIn, panelBeside } from './sites';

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
    job: { title: 'Harbour Pilot', company: 'Practice Studio', from: 'page' },
    address: GREENHOUSE.address,
  });
  expect(await page.content()).toBe(before);
});

test('the side panel shows the job the page’s menu saved in its tab, at the tab’s own address', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
  // As the background keeps a press, in the browser's session storage.
  const press = (address: string) =>
    serviceWorker.evaluate(
      async ({ pattern, address }) => {
        const [tab] = await chrome.tabs.query({ url: pattern });
        if (tab?.id === undefined) throw new Error(`No tab is open at ${pattern}.`);
        const job = {
          id: 'a1',
          title: 'Deck Officer',
          company: 'Island Lines',
          place: 'Portsmouth',
          stage: 'saved',
        };
        await chrome.storage.session.set({
          [`menuSave ${String(tab.id)}`]: { address, save: { is: 'saved', job } },
        });
        return `menuSave ${String(tab.id)}`;
      },
      { pattern: `${GREENHOUSE.origin}/*`, address },
    );

  const key = await press(GREENHOUSE.address);
  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  await expect(panel.getByRole('region', { name: 'Deck Officer' })).toContainText(
    'Island Lines · Portsmouth',
  );

  await panel.getByRole('button', { name: 'Skip' }).click();
  await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
  await expect
    .poll(() => serviceWorker.evaluate(async (key) => chrome.storage.session.get(key), key))
    .toEqual({});
});
