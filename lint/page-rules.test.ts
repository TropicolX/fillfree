import { ESLint, Linter } from 'eslint';
import { resolve } from 'node:path';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { PAGE_SELECTORS, SRC_SELECTORS } from './page-rules.js';

const ROOT = resolve(import.meta.dirname, '..');

describe('the job-site lint rules', () => {
  const linter = new Linter({ configType: 'flat' });
  const config = [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tseslint.parser, sourceType: 'module' },
      rules: { 'no-restricted-syntax': ['error', ...SRC_SELECTORS, ...PAGE_SELECTORS] },
    },
  ] as Linter.Config[];
  const problems = (code: string) => linter.verify(code, config, { filename: 'page.ts' }).length;

  it.each([
    ["window.postMessage({ hi: 1 }, '*');", 'a message to the page'],
    ["postMessage('hi');", 'a bare postMessage'],
    ["frame.contentWindow.postMessage('hi', '*');", 'a message to a frame'],
    ["host.attachShadow({ mode: 'open' });", 'an open shadow root'],
    ['host.attachShadow(options);', 'a shadow root whose mode is not written out'],
    ["const src = browser.runtime.getURL('/icon.svg');", 'an extension URL'],
    ["document.fonts.add(new FontFace('x', 'url(a.woff2)'));", 'a font added to the document'],
    ["browser.scripting.executeScript({ target, func, world: 'MAIN' });", "the page's own world"],
    ["window['postMessage']({ hi: 1 }, '*');", 'a message through a computed name'],
    ["host['attachShadow']({ mode: 'open' });", 'an open shadow root through a computed name'],
    ['const { getURL } = browser.runtime;', 'getURL taken out of runtime'],
    ["import logo from '../assets/logo.svg';", "an asset's URL"],
    ['const here = import.meta.url;', 'the module URL'],
    ["localStorage.setItem('seen', '1');", "the page's localStorage"],
    ['sessionStorage.clear();', "the page's sessionStorage"],
    ["indexedDB.open('cache');", "the page's IndexedDB"],
    ["document.cookie = 'seen=1';", "the page's cookies"],
    ["caches.open('assets');", "the page's Cache Storage"],
    [
      "import { getDb } from '../storage/db';",
      "fillfree's database, which would open in the page's origin",
    ],
    ["import { SecretStore } from '../secrets/secret-store';", "fillfree's secrets"],
    ["import logo from '../assets/logo.svg?url';", "an asset's URL, asked for by ?url"],
    ["import worker from './worker.js?url';", 'any module URL, asked for by ?url'],
    ["const logo = import('../assets/logo.svg');", "an asset's URL, imported on demand"],
    ["export { default as logo } from '../assets/logo.svg';", "an asset's URL, passed on"],
    ["const db = import('../storage/db');", "fillfree's database, imported on demand"],
    ["export { getDb } from '../storage/db';", "fillfree's database, passed on"],
    ["export * from '../secrets/secret-store';", "fillfree's secrets, passed on"],
    [
      "ctx.addEventListener(window, 'wxt:locationchange', onMove);",
      "WXT's location-change event, sent on the page's window",
    ],
  ])('rejects %s (%s)', (code) => {
    expect(problems(code)).toBeGreaterThan(0);
  });

  it.each([
    ["port.postMessage({ type: 'progress' });", 'a runtime port'],
    ["this.port.postMessage({ type: 'progress' });", 'a runtime port on an object'],
    ["host.attachShadow({ mode: 'closed' });", 'a closed shadow root'],
    ["browser.scripting.executeScript({ target, func, world: 'ISOLATED' });", 'the isolated world'],
    ["import icon from '../assets/icon.svg?raw';", "an asset's text, inlined"],
    ["import styles from './review.css?inline';", 'a stylesheet as text, for the shadow root'],
    ["import type { Settings } from '../storage/settings';", "a type from fillfree's storage"],
    ["export type { Settings } from '../storage/settings';", 'a type passed on'],
  ])('allows %s (%s)', (code) => {
    expect(problems(code)).toBe(0);
  });

  it('apply to content scripts and src/page only, and the main-world rule everywhere', async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const selectorsFor = async (file: string) => {
      const rule = ((await eslint.calculateConfigForFile(file)) as Linter.Config).rules?.[
        'no-restricted-syntax'
      ];
      return Array.isArray(rule)
        ? rule.slice(1).map((entry) => (entry as { selector: string }).selector)
        : [];
    };
    const page = PAGE_SELECTORS.map((entry) => entry.selector);
    const everywhere = SRC_SELECTORS.map((entry) => entry.selector);

    for (const file of [
      'src/entrypoints/job.content.ts',
      'src/entrypoints/job.content/index.tsx',
      'src/entrypoints/content.ts',
      'src/entrypoints/content/index.tsx',
      'src/page/reader.ts',
    ]) {
      expect(await selectorsFor(file), file).toEqual(
        expect.arrayContaining([...page, ...everywhere]),
      );
    }
    for (const file of ['src/ui/theme.ts', 'src/entrypoints/background.ts']) {
      const selectors = await selectorsFor(file);
      expect(selectors, file).toEqual(expect.arrayContaining(everywhere));
      expect(
        selectors.filter((selector) => page.includes(selector)),
        file,
      ).toEqual([]);
    }
  });
});
