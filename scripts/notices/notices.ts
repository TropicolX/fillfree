// THIRD_PARTY_NOTICES.md, written from what the builds contain. Run: pnpm notices
// e2e/notices.spec.ts fails when the file is out of date, or when a build ships a package under a
// licence that can't go out with fillfree's AGPL-3.0-or-later code.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BundledPackage } from '../build/bundled-packages';

const ROOT = resolve(import.meta.dirname, '../..');
/** The builds whose contents the notices cover (release builds ship the same packages). */
const BUILDS = ['chrome-mv3', 'edge-mv3', 'firefox-mv3'];

/**
 * Licences whose code may ship inside fillfree under AGPL-3.0-or-later: permissive ones, and the SIL
 * Open Font License for the fonts, which go out beside the code rather than mixed into it.
 */
export const ALLOWED_LICENCES: ReadonlySet<string> = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'OFL-1.1',
  'Unlicense',
  'Zlib',
]);

/**
 * Whether code under `licence` may ship: one of `ALLOWED_LICENCES`, or an SPDX expression of them,
 * as "(MIT AND Zlib)" where each is allowed, or "(MIT OR GPL-3.0-only)" where one is. Anything else,
 * nested parentheses or an exception ("WITH") among them, is refused.
 */
export function canShip(licence: string): boolean {
  const expression = licence.replace(/^\((.*)\)$/u, '$1');
  if (/[()]/u.test(expression)) return false;
  return expression
    .split(' OR ')
    .some((choice) => choice.split(' AND ').every((part) => ALLOWED_LICENCES.has(part.trim())));
}

export interface PackageNotice {
  name: string;
  version: string;
  licence: string;
  source: string | undefined;
  /** The package's licence and notice files, or what stands in for them when it ships none. */
  text: string;
}

/** The standard MIT terms, for an MIT package that ships no licence file of its own. */
const MIT_TERMS = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/**
 * Licence files that go on to cover code bundled into the package's own tools. fillfree's build
 * holds only the package's own helpers (Vite's module-loading helpers), so the notices stop there.
 */
const OWN_PART_ENDS: Readonly<Record<string, string>> = {
  vite: '# Licenses of bundled dependencies',
};

const LICENCE_FILE = /^(licen[cs]e|copying)(-[\w-]+)?(\.(md|txt))?$/i;
const NOTICE_FILE = /^notice(\.(md|txt))?$/i;

interface Manifest {
  version?: string;
  license?: unknown;
  author?: unknown;
  repository?: unknown;
}

/** A package.json `repository` as a link a person can open. */
function sourceOf(repository: unknown): string | undefined {
  const url =
    typeof repository === 'string'
      ? repository
      : typeof repository === 'object' && repository !== null && 'url' in repository
        ? String(repository.url)
        : undefined;
  if (!url) return undefined;
  const github = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(url);
  if (github) return `https://github.com/${github[1] ?? ''}`;
  return url
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/\.git$/, '');
}

const authorOf = (author: unknown): string | undefined =>
  typeof author === 'string'
    ? author.replace(/\s*[<(].*$/, '')
    : typeof author === 'object' && author !== null && 'name' in author
      ? String(author.name)
      : undefined;

/** Line endings and trailing spaces evened out, so the file is the same on every machine. */
const tidy = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();

/** One package's notice, read from its folder (relative to the repo, as the builds record it). */
export function readPackage({ name, dir }: BundledPackage, root = ROOT): PackageNotice {
  const folder = resolve(root, dir);
  const manifest = JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf8')) as Manifest;
  const licence = typeof manifest.license === 'string' ? manifest.license : 'UNKNOWN';
  const files = readdirSync(folder).sort();
  const texts = [
    ...files.filter((file) => LICENCE_FILE.test(file)),
    ...files.filter((file) => NOTICE_FILE.test(file)),
  ].map((file) => {
    const text = readFileSync(resolve(folder, file), 'utf8');
    const end = OWN_PART_ENDS[name];
    const cut = end === undefined ? -1 : text.indexOf(end);
    if (end !== undefined && cut === -1)
      throw new Error(`${name}: its licence file changed shape.`);
    return cut === -1
      ? tidy(text)
      : `${tidy(text.slice(0, cut))}\n\n(The rest of ${name}'s ${file} covers code bundled into its own tools, which fillfree's build doesn't contain.)`;
  });
  if (texts.length === 0) {
    const author = authorOf(manifest.author);
    const by = author ? `, by ${author}` : '';
    const terms = licence === 'MIT' ? `\n\n${MIT_TERMS}` : '';
    texts.push(
      `${name} ships no licence file. Its package.json gives the licence as ${licence}${by}.${terms}`,
    );
  }
  return {
    name,
    version: manifest.version ?? 'unknown',
    licence,
    source: sourceOf(manifest.repository),
    text: texts.join('\n\n'),
  };
}

/** Every package the builds ship, each once, by name. */
export function readBuilds(root = ROOT): PackageNotice[] {
  const packages = new Map<string, BundledPackage>();
  for (const build of BUILDS) {
    const file = resolve(root, '.output', `${build}.packages.json`);
    if (!existsSync(file)) throw new Error(`No ${build} build to read. Run pnpm notices.`);
    for (const bundled of JSON.parse(readFileSync(file, 'utf8')) as BundledPackage[]) {
      packages.set(bundled.name, bundled);
    }
  }
  return [...packages.values()]
    .map((bundled) => readPackage(bundled, root))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const FENCE = '~~~';

export function renderNotices(packages: readonly PackageNotice[]): string {
  // Packages with the same licence text share one copy of it.
  const byText = new Map<string, PackageNotice[]>();
  for (const notice of packages)
    byText.set(notice.text, [...(byText.get(notice.text) ?? []), notice]);
  const fonts = packages.filter(({ name }) => name.startsWith('@fontsource'));
  return `# Third-party notices

fillfree's own code is free software under the GNU Affero General Public License, version 3 or
later (see LICENSE). The extension also ships the third-party code and fonts below, each under its
own licence. Each of them can be shipped with AGPL-3.0-or-later code.

This file is written by \`pnpm notices\` from what the Chrome and Firefox builds contain; a test
fails when it falls out of date. Every build carries a copy, next to LICENSE.

## Code and fonts in the extension

| Package | Version | Licence | Source |
| --- | --- | --- | --- |
${packages.map((p) => `| \`${p.name}\` | ${p.version} | ${p.licence} | ${p.source ?? 'not given'} |`).join('\n')}

The fonts are ${fonts.map(({ name }) => `\`${name}\``).join(' and ')}, under the SIL Open Font License
1.1. Its full text is below, with each font's copyright line.

## Icons and logos

fillfree's icons are drawn in its own source; no icon set is bundled. One mark in the extension
isn't fillfree's: the ChatGPT logo on the "Continue with ChatGPT" button. It is OpenAI's trademark,
used as OpenAI's Sign in with ChatGPT guidelines require, and fillfree's licence doesn't cover it.

## Licence texts
${[...byText.entries()]
  .map(([text, notices]) => {
    if (text.includes(FENCE))
      throw new Error(`${notices[0]?.name ?? ''}: its licence holds ${FENCE}.`);
    const names = notices.map(({ name }) => `\`${name}\``).join(', ');
    return `\n### ${names}\n\n${FENCE}text\n${text}\n${FENCE}\n`;
  })
  .join('')}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const packages = readBuilds();
  const refused = packages.filter(({ licence }) => !canShip(licence));
  if (refused.length > 0) {
    throw new Error(
      `Licences fillfree can't ship: ${refused.map((p) => `${p.name} (${p.licence})`).join(', ')}`,
    );
  }
  writeFileSync(resolve(ROOT, 'THIRD_PARTY_NOTICES.md'), renderNotices(packages));
  console.log(`THIRD_PARTY_NOTICES.md: ${String(packages.length)} packages.`);
}
