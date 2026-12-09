import { resolve } from 'node:path';
import {
  ADDON_UUID,
  CONTROL_ADDON_UUID,
  FIREFOX_EXTENSION_PATH,
  expect,
  test,
} from './firefox/fixtures';
import { buildFiles, probeScript } from './page-traces';
import { FIXTURE_ORIGIN } from './server';

test('a job site gets nothing back for any file in the Firefox build (SPEC 2.6)', async ({
  extension: { firefox },
}) => {
  const control = await firefox.installTemporaryAddon(
    resolve(import.meta.dirname, 'control-extension'),
  );
  try {
    const urls = buildFiles(FIREFOX_EXTENSION_PATH).map(
      (file) => `moz-extension://${ADDON_UUID}/${file}`,
    );
    const exposed = `moz-extension://${CONTROL_ADDON_UUID}/exposed.txt`;
    const tab = await firefox.open(`${FIXTURE_ORIGIN}/`);

    const answered = await firefox.evaluate<string[]>(tab, probeScript([...urls, exposed]));

    // The control's file answering proves the probe can see an exposed file.
    expect(answered).toEqual([exposed]);
  } finally {
    await firefox.send('webExtension.uninstall', { extension: control });
  }
});
