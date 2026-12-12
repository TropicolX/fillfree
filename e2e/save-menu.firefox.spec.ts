import { EXTENSION_ORIGIN, expect, test } from './firefox/fixtures';

/* The page menu's "Save this job to fillfree" in Firefox, whose menus fillfree's pages share. */

test('the page menu has its item once fillfree is installed', async ({
  extension: { firefox },
}) => {
  const tab = await firefox.open(`${EXTENSION_ORIGIN}/manifest.json`);
  // Changing an item that isn't there fails: so a change to nothing says it's there.
  await expect
    .poll(() =>
      firefox.evaluate<string>(
        tab,
        "browser.contextMenus.update('fillfree-save-job', {}).then(() => 'there', String)",
      ),
    )
    .toBe('there');
});
