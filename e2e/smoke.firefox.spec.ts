import { FIREFOX_ADDON_ID } from '../wxt.config';
import { EXTENSION_ORIGIN, expect, test } from './firefox/fixtures';

test('the Firefox build installs as a temporary add-on', ({ extension }) => {
  expect(extension.installedId).toBe(FIREFOX_ADDON_ID);
});

test('its files load from the pinned moz-extension origin as Manifest V3', async ({
  extension: { firefox },
}) => {
  const tab = await firefox.open(`${EXTENSION_ORIGIN}/manifest.json`);
  const manifest = await firefox.evaluate<{
    manifest_version: number;
    name: string;
    browser_specific_settings: { gecko: { data_collection_permissions: unknown } };
  }>(tab, 'JSON.parse(document.body.textContent)');
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.name).toBe('fillfree');
  expect(manifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({
    required: ['none'],
    optional: ['technicalAndInteraction'],
  });
});

test('script in extension pages can await promises', async ({ extension: { firefox } }) => {
  const tab = await firefox.open(`${EXTENSION_ORIGIN}/manifest.json`);
  const name = await firefox.evaluate<string>(
    tab,
    "fetch('/manifest.json').then((response) => response.json()).then((manifest) => manifest.name)",
  );
  expect(name).toBe('fillfree');
});
