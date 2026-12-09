import { resolve } from 'node:path';
import { EXTENSION_PATH, expect, extensionWorker, test } from './fixtures';
import { buildFiles, findTraces, probeScript } from './page-traces';

/** A test-only extension that exposes one file to every page, as a careless extension would. */
const CONTROL_PATH = resolve(import.meta.dirname, 'control-extension');

test.describe('a job site looking for fillfree (SPEC 2.6)', () => {
  test.use({ extraExtensions: [CONTROL_PATH] });

  test('gets nothing back for any file in the build', async ({ context, page, extensionId }) => {
    const control = new URL((await extensionWorker(context, 'probe control')).url()).host;
    const files = buildFiles(EXTENSION_PATH);
    const urls = files.map((file) => `chrome-extension://${extensionId}/${file}`);
    const exposed = `chrome-extension://${control}/exposed.txt`;
    await page.goto('/');

    const answered = await page.evaluate<string[]>(probeScript([...urls, exposed]));

    // The control's file answering proves the probe can see an exposed file.
    expect(answered).toEqual([exposed]);
    expect(files).toEqual(expect.arrayContaining(['manifest.json', 'background.js']));
  });

  test('finds no trace of it on the page', async ({ page }) => {
    await page.goto('/');

    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('would find the traces a careless extension leaves', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      const host = document.createElement('div');
      host.className = 'fillfree-review';
      host.attachShadow({ mode: 'open' }).innerHTML = '<span data-from="fillfree">hi</span>';
      const image = document.createElement('img');
      image.src = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/icon.png';
      const style = document.createElement('style');
      style.textContent =
        '.x { background: url(chrome-extension://abcdefghijklmnopabcdefghijklmnop/a.png); }';
      const firefoxIcon = document.createElement('span');
      firefoxIcon.dataset['src'] = 'moz-extension://5b0f3c2e-8d4a-4f6b-9c1e-2a7d6e4f8b10/icon.svg';
      document.body.append(host, image, style, firefoxIcon);
      document.fonts.add(new FontFace('fillfree text', 'local(Arial)'));
      Object.assign(window, { fillfreeLoaded: true });
      localStorage.setItem('fillfree-seen', '1');
      await new Promise((resolve) => {
        indexedDB.open('fillfree').onsuccess = resolve;
      });
    });

    const places = (await page.evaluate(findTraces)).map((trace) => trace.split(':')[0]);

    expect(places).toEqual(
      expect.arrayContaining([
        'page class',
        'page open shadow root data-from',
        'page src',
        'page data-src',
        'style rule',
        'font face',
        'global',
        'page storage key',
        'IndexedDB database',
      ]),
    );
  });
});
