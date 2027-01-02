import { chromium, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PROGRAM_FILE } from '../../src/ai/desktop/offered';
import { FIREFOX_ADDON_ID } from '../../wxt.config';
import { FirefoxBidi } from '../firefox/bidi';
import { buildFiles } from '../page-traces';

const ROOT = resolve(import.meta.dirname, '../..');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  version: string;
};
const zipFor = (target: string): string =>
  join(ROOT, '.output', `fillfree-${version}-${target}.zip`);

/** File names inside a zip, from the system `unzip` (macOS and Linux have it). */
function entries(zip: string): string[] {
  return execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

/**
 * Where each Chromium-family zip is loaded. Edge loads in the installed Microsoft Edge. Branded
 * Chrome ignores --load-extension, so the Chrome zip loads in Playwright's Chromium.
 */
const CHROMIUM_TARGETS = [
  { target: 'chrome', channel: 'chromium', browser: "Playwright's Chromium" },
  { target: 'edge', channel: 'msedge', browser: 'Microsoft Edge' },
] as const;

for (const { target, channel, browser } of CHROMIUM_TARGETS) {
  test(`the ${target} zip unpacks into an extension that loads in ${browser}`, async () => {
    // Chrome and Edge install a zip by unpacking it and choosing "Load unpacked"; do the same.
    const dir = mkdtempSync(join(tmpdir(), `fillfree-${target}-`));
    try {
      execFileSync('unzip', ['-q', zipFor(target), '-d', dir]);
      const context = await chromium.launchPersistentContext('', {
        channel,
        args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
      });
      try {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
        const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
        expect(manifest).toMatchObject({ manifest_version: 3, name: 'fillfree', version });
      } finally {
        await context.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('the Firefox zip installs in Firefox', async () => {
  const firefox = await FirefoxBidi.launch({ prefs: {} });
  try {
    expect(await firefox.installTemporaryAddon(zipFor('firefox'), 'archivePath')).toBe(
      FIREFOX_ADDON_ID,
    );
  } finally {
    await firefox.close();
  }
});

test('the sources zip for Mozilla review holds no secrets or build output', () => {
  const names = entries(zipFor('sources'));
  expect(names).toEqual(
    expect.arrayContaining(['package.json', 'pnpm-lock.yaml', 'wxt.config.ts']),
  );
  const unwanted = names.filter((name) =>
    /(^|\/)\.env(\.|$)|^\.output\/|^node_modules\/|^\.git\//.test(name),
  );
  expect(unwanted).toEqual([]);
});

test('the release zips carry React as built for production, not its development build', () => {
  for (const target of ['chrome', 'edge', 'firefox']) {
    // Every script in the zip, as one text: `unzip -p` writes the matching files' contents.
    const scripts = execFileSync('unzip', ['-p', zipFor(target), '*.js'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    // The development build's JSX helper, and a warning only that build carries.
    expect(scripts.includes('jsxDEV'), target).toBe(false);
    expect(scripts.includes('Each child in a list should have a unique'), target).toBe(false);
  }
});

test('the release zips leave out the gallery and the harness, which are only for tests', () => {
  for (const target of ['chrome', 'edge', 'firefox']) {
    const pages = entries(zipFor(target)).filter((name) =>
      /(^|\/)(gallery|harness)[.-]/.test(name),
    );
    expect(pages, target).toEqual([]);
  }
});

test('the release zips leave out the helper program, unless they were built to have it', () => {
  for (const target of ['chrome', 'edge', 'firefox']) {
    expect(entries(zipFor(target)).includes(PROGRAM_FILE), target).toBe(
      process.env['WXT_HELPER'] === 'true',
    );
  }
});

test('pnpm build:firefox reproduces the Firefox zip, as Mozilla reviewers rebuild it', () => {
  // A full build, which can take longer than a test's default 30 seconds on a slow machine.
  test.setTimeout(180_000);
  execFileSync('pnpm', ['build:firefox'], { cwd: ROOT, stdio: 'pipe' });
  const built = buildFiles(join(ROOT, '.output', 'firefox-mv3')).sort();
  const zipped = entries(zipFor('firefox'))
    .filter((name) => !name.endsWith('/'))
    .sort();
  expect(built).toEqual(zipped);
});
