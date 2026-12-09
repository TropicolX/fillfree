import { expect, test } from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIREFOX_ADDON_ID } from '../wxt.config';
import { FirefoxBidi } from './firefox/bidi';
import { ADDON_UUID, EXTENSION_ORIGIN, FIREFOX_EXTENSION_PATH } from './firefox/fixtures';

/*
 * Onboarding opens by itself on first install only, never on update (SPEC 4.1). Chrome reloads an
 * extension loaded from the command line as a fresh install at every start, so the update is
 * tested here: Firefox installs a newer version over the one it has, as an update does.
 */

/** The tabs open at one of fillfree's pages. */
async function tabsAt(firefox: FirefoxBidi, path: string) {
  const { contexts } = (await firefox.send('browsingContext.getTree', {})) as {
    contexts: { context: string; url: string }[];
  };
  return contexts.filter(({ url }) => url.startsWith(`${EXTENSION_ORIGIN}${path}`));
}

test("opens onboarding on install, and doesn't open it again when fillfree updates", async () => {
  const firefox = await FirefoxBidi.launch({
    prefs: {
      'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ADDON_ID]: ADDON_UUID }),
      'devtools.jsonview.enabled': false,
    },
  });
  // Its own copy of the build, so the update can change it.
  const build = await mkdtemp(join(tmpdir(), 'fillfree-firefox-'));
  await cp(FIREFOX_EXTENSION_PATH, build, { recursive: true });
  try {
    await firefox.installTemporaryAddon(build);
    await expect.poll(async () => (await tabsAt(firefox, '/onboarding.html')).length).toBe(1);
    for (const { context } of await tabsAt(firefox, '/onboarding.html')) {
      await firefox.send('browsingContext.close', { context });
    }

    const manifestPath = join(build, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { version: string };
    manifest.version = '0.1.999';
    await writeFile(manifestPath, JSON.stringify(manifest));
    await firefox.installTemporaryAddon(build);

    const tab = await firefox.open(`${EXTENSION_ORIGIN}/manifest.json`);
    expect(
      await firefox.evaluate<string>(tab, 'JSON.parse(document.body.textContent).version'),
    ).toBe('0.1.999');
    // Long enough for the install handler to have run and opened a tab, had it meant to.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(await tabsAt(firefox, '/onboarding.html')).toEqual([]);
  } finally {
    await firefox.close();
    await rm(build, { recursive: true, force: true });
  }
});
