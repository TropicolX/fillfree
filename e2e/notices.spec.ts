import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALLOWED_LICENCES, readBuilds, renderNotices } from '../scripts/notices/notices';
import { SHIPPED_LICENCES } from '../wxt.config';

/*
 * fillfree is AGPL-3.0-or-later (SPEC 2.8), so everything the builds ship must be under a licence
 * that can go out with it, and THIRD_PARTY_NOTICES.md must name all of it. The builds record what
 * they contain (scripts/build/bundled-packages.ts); `pnpm notices` rewrites the file from that.
 */

const ROOT = resolve(import.meta.dirname, '..');
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8');

test('the builds ship only code under licences that can go out with AGPL-3.0-or-later', () => {
  const refused = readBuilds().filter(({ licence }) => !ALLOWED_LICENCES.has(licence));
  expect(refused.map(({ name, licence }) => `${name} (${licence})`)).toEqual([]);
});

test('THIRD_PARTY_NOTICES.md is up to date with what the builds ship (pnpm notices)', () => {
  expect(read('THIRD_PARTY_NOTICES.md')).toBe(renderNotices(readBuilds()));
});

test('every build carries the licence and the notices', () => {
  for (const build of ['chrome-mv3', 'firefox-mv3']) {
    for (const [file, shipped] of SHIPPED_LICENCES) {
      expect(read(`.output/${build}/${shipped}`), `${build}/${shipped}`).toBe(read(file));
    }
  }
});
