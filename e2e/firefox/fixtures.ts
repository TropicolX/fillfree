import { test as base } from '@playwright/test';
import { resolve } from 'node:path';
import { FIREFOX_ADDON_ID } from '../../wxt.config';
import { FirefoxBidi } from './bidi';

/** The production Firefox build; `pnpm e2e` builds it before the tests run. */
export const FIREFOX_EXTENSION_PATH = resolve(import.meta.dirname, '../../.output/firefox-mv3');

/** Pinned so tests can open the extension's pages at a known moz-extension:// origin. */
export const ADDON_UUID = '5b0f3c2e-8d4a-4f6b-9c1e-2a7d6e4f8b10';
export const EXTENSION_ORIGIN = `moz-extension://${ADDON_UUID}`;

/** The test-only control add-on in e2e/control-extension, pinned the same way. */
export const CONTROL_ADDON_ID = 'probe-control@fillfree.test';
export const CONTROL_ADDON_UUID = '9d2e4a6c-1b3f-4c5d-8e7a-0f1e2d3c4b5a';

interface FirefoxExtension {
  firefox: FirefoxBidi;
  /** What Firefox reported when it installed the add-on. */
  installedId: string;
}

/** One stock Firefox per worker, with the built add-on installed as a temporary add-on. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- no per-test fixtures
export const test = base.extend<{}, { extension: FirefoxExtension }>({
  extension: [
    // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const firefox = await FirefoxBidi.launch({
        prefs: {
          'extensions.webextensions.uuids': JSON.stringify({
            [FIREFOX_ADDON_ID]: ADDON_UUID,
            [CONTROL_ADDON_ID]: CONTROL_ADDON_UUID,
          }),
          // Show raw JSON instead of the JSON viewer, so tests can read extension files as text.
          'devtools.jsonview.enabled': false,
          // A site the add-on asks for is granted with no prompt, as the person's "Allow" would:
          // a test can't answer Firefox's. It still has to be asked from the person's input.
          'extensions.webextOptionalPermissionPrompts': false,
        },
      });
      // Close Firefox even when the install fails, or the process and its profile outlive the run.
      try {
        const installedId = await firefox.installTemporaryAddon(FIREFOX_EXTENSION_PATH);
        await use({ firefox, installedId });
      } finally {
        await firefox.close();
      }
    },
    { scope: 'worker' },
  ],
});

export const { expect } = test;
