import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import { defineConfig } from 'wxt';
import { ICON_SIZES, renderIcons, type IconSize } from './scripts/brand/render-icons';
import { bundledPackages, type BundledPackage } from './scripts/build/bundled-packages';
import { contentScriptsWithoutPageSignals } from './scripts/build/content-scripts-without-page-signals';
import { helperProgram } from './scripts/build/helper-program';
import { pdfjsWithoutDynamicImport } from './scripts/build/pdfjs-without-dynamic-import';
import { renderBlockingScripts } from './scripts/build/render-blocking-scripts';
import { zodWithoutEval } from './scripts/build/zod-without-eval';
import { isOffered, PROGRAM_FILE } from './src/ai/desktop/offered';
import { OPTIONAL_HOSTS, REQUIRED_HOSTS } from './src/permissions/hosts';

/*
 * A release is a production build. WXT sets NODE_ENV to the mode when nothing has set it, and React
 * (and its JSX transform) treats only "production" as production, so `--mode release` would build
 * React's development version into the release zips. WXT reads this file after setting it, and Vite
 * reads it after that; the mode still marks the build as a release (no gallery or harness).
 */
if (process.env['NODE_ENV'] === 'release') process.env['NODE_ENV'] = 'production';

/** Firefox needs a stable add-on ID for storage and for signing; the other browsers derive their own. */
export const FIREFOX_ADDON_ID = 'fillfree@job-search.extension';

const icons = (sizes: readonly IconSize[]): Record<string, string> =>
  Object.fromEntries(sizes.map((size) => [String(size), `icons/${size}.png`]));

/** fillfree's licence and the third-party notices, each with its name in a build. */
export const SHIPPED_LICENCES = [
  ['LICENSE', 'LICENSE.txt'],
  ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.txt'],
] as const;

/** Every npm package with code or files in this build, for THIRD_PARTY_NOTICES.md. */
const bundled = new Map<string, BundledPackage>();
/** pnpm installs a package's dependencies beside it, so Vite sits next to WXT, and Rolldown next to Vite. */
const beside = (dir: string, name: string) => realpathSync(resolve(dir, '..', name));
const viteDir = beside(realpathSync('node_modules/wxt'), 'vite');
const bundlerDir = (name: string) => (name === 'vite' ? viteDir : beside(viteDir, name));

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [
      zodWithoutEval(),
      pdfjsWithoutDynamicImport(),
      contentScriptsWithoutPageSignals(),
      renderBlockingScripts(),
      bundledPackages(bundled, bundlerDir),
    ],
    build: {
      // Vite's 500 kB line is for files downloaded from a server; an extension's load from disk.
      // Three are over it: the service worker (about 1.1 MB), which can't be cut, as a worker
      // can't load code on demand; the chunk with pdf-lib's fontkit (940 kB), as fontkit alone is
      // 570 kB; and the dashboard (about 550 kB), which could be split by page, at the cost of a
      // wait between pages. The line sits above the largest, so a big new dependency still shows.
      chunkSizeWarningLimit: 1200,
    },
  }),
  // Explicit imports everywhere: easier to read, and lint and the type checker see every dependency.
  imports: false,
  // SPEC 3: Manifest V3 for every browser. WXT would otherwise build Firefox as MV2.
  manifestVersion: 3,
  // WXT 0.21.5 checks a minified property name (`gecko.ln`) instead of `data_collection_permissions`,
  // so it warns even though the manifest below declares it. The test in e2e/ checks the real key.
  suppressWarnings: { firefoxDataCollection: true },
  // One folder per browser in every mode, so `pnpm build:firefox` writes exactly what the release zip
  // holds, where Mozilla's reviewers will look for it.
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}',
  zip: {
    // The sources zip is what Mozilla's reviewers rebuild from. WXT already skips git-ignored files;
    // this names the secrets explicitly too, and e2e/release checks the zip.
    excludeSources: ['.env', '.env.*', '**/.env', '**/.env.*'],
    // The same names in every mode (release zips are built with --mode release), so checks find them.
    artifactTemplate: '{{name}}-{{version}}-{{browser}}.zip',
    sourcesTemplate: '{{name}}-{{version}}-sources.zip',
  },
  hooks: {
    // The component gallery and the test harness are for tests and screenshots, so release zips
    // (built with --mode release) leave them out.
    'entrypoints:resolved': (wxt, entrypoints) => {
      if (wxt.config.mode !== 'release') return;
      for (const name of ['gallery', 'harness']) {
        const index = entrypoints.findIndex((entrypoint) => entrypoint.name === name);
        if (index !== -1) entrypoints.splice(index, 1);
      }
    },
    // The PNG icons are drawn from the brand SVGs on every build, so the SVGs stay the only source.
    'build:publicAssets': async (wxt, files) => {
      const rendered = await renderIcons(
        resolve(wxt.config.srcDir, 'assets/brand'),
        resolve(wxt.config.wxtDir, 'icons'),
      );
      for (const [size, absoluteSrc] of rendered) {
        files.push({ absoluteSrc, relativeDest: `icons/${size}.png` });
      }
      // The licences go with the code they cover: fillfree's own, and the third-party notices.
      // Each as .txt, so a browser shows it when settings' about line opens it: without, Chrome
      // gives the licence to the downloads (no type) and the notices too (Markdown).
      for (const [name, shipped] of SHIPPED_LICENCES) {
        files.push({ absoluteSrc: resolve(wxt.config.root, name), relativeDest: shipped });
      }
      // The helper program, for the file a person adds to Claude's app. Nothing here runs it.
      if (isOffered(wxt.config.mode, process.env['WXT_HELPER'] ?? '')) {
        const program = resolve(wxt.config.wxtDir, PROGRAM_FILE);
        mkdirSync(wxt.config.wxtDir, { recursive: true });
        writeFileSync(program, JSON.stringify(helperProgram(resolve(wxt.config.root, 'helper'))));
        files.push({ absoluteSrc: program, relativeDest: PROGRAM_FILE });
      }
    },
    // What went into the build, beside it rather than in it: `pnpm notices` and e2e/notices read it.
    'build:done': (wxt) => {
      const packages = [...bundled.values()]
        .map(({ name, dir }) => ({ name, dir: relative(wxt.config.root, dir) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const file = resolve(wxt.config.outBaseDir, `${basename(wxt.config.outDir)}.packages.json`);
      writeFileSync(file, `${JSON.stringify(packages, null, 2)}\n`);
    },
  },
  manifest: ({ browser }) => ({
    // The name is always lowercase, one word, store title included.
    name: 'fillfree',
    short_name: 'fillfree',
    description:
      'fillfree finds the jobs, fills the forms and tracks every reply. Free, with no account, on AI you already have.',
    // And in Chrome and Edge, an offscreen page that reads postings for the background, whose
    // service worker has no HTML parser. Firefox's background is a page, and has one. The page's
    // own menu saves the job it shows, reading that tab for that press only (SPEC 4.11).
    permissions: [
      'storage',
      'notifications',
      'alarms',
      'contextMenus',
      'activeTab',
      'scripting',
      ...(browser === 'firefox' ? [] : ['offscreen']),
    ],
    // Keeping the computer awake while a queue runs (SPEC 4.9), asked for on the click that
    // starts the first queue. Firefox has no power API, and its add-on lint fails on the name.
    ...(browser !== 'firefox' && { optional_permissions: ['power'] }),
    // Site access (SPEC 2.7): the job boards and ATS sites fillfree supports, and every other site
    // only once the user allows it.
    host_permissions: REQUIRED_HOSTS.map((host) => host.pattern),
    optional_host_permissions: [...OPTIONAL_HOSTS],
    icons: icons(ICON_SIZES),
    action: { default_title: 'fillfree', default_icon: icons([16, 24, 32]) },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: FIREFOX_ADDON_ID,
          strict_min_version: '142.0',
          // SPEC 2.9: nothing is required. The anonymous daily totals are Firefox's optional
          // "technical and interaction data", which settings' switch asks for and removes, and
          // which Firefox's install dialog and add-ons manager show too.
          data_collection_permissions: {
            required: ['none'],
            optional: ['technicalAndInteraction'],
          },
        },
      },
    }),
  }),
});
