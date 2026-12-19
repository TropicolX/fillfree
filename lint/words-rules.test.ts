import { ESLint, Linter } from 'eslint';
import { resolve } from 'node:path';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { WORDS_SELECTORS } from './words-rules.js';

const ROOT = resolve(import.meta.dirname, '..');

describe('the rule that days and counts say their language', () => {
  const linter = new Linter({ configType: 'flat' });
  const config = [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tseslint.parser, sourceType: 'module' },
      rules: { 'no-restricted-syntax': ['error', ...WORDS_SELECTORS] },
    },
  ] as Linter.Config[];
  const problems = (code: string) => linter.verify(code, config, { filename: 'words.ts' }).length;

  it.each([
    ['const said = count.toLocaleString();', 'a count in the browser’s language'],
    ['const said = (at + 1).toLocaleString();', 'a sum, the same'],
    ["const day = then.toLocaleDateString(undefined, { month: 'short' });", 'a day, undefined'],
    ['const time = then.toLocaleTimeString();', 'a time'],
    ['const at = new Date().toLocaleString();', 'a date and time'],
    ['const days = new Intl.DateTimeFormat();', 'a day formatter with no language'],
    ["const pay = new Intl.NumberFormat(undefined, { style: 'currency' });", 'money, undefined'],
    ['const ago = new Intl.RelativeTimeFormat();', 'a time ago'],
    ['const list = new Intl.ListFormat(undefined);', 'a list'],
    ['const plural = new Intl.PluralRules();', 'plurals'],
    ['const days = Intl.DateTimeFormat();', 'a formatter called without new'],
  ])('rejects %s (%s)', (code) => {
    expect(problems(code)).toBe(1);
  });

  it.each([
    ['const said = count.toLocaleString(writtenIn());', 'a count in fillfree’s English'],
    ['const said = figure(count);', 'a count through figure'],
    ["const day = then.toLocaleDateString(locale ?? writtenIn(), { month: 'short' });", 'a day'],
    ["const pay = new Intl.NumberFormat('en-GB', { style: 'currency' });", 'a language named'],
    ['const order = new Intl.DateTimeFormat(language, { day: "numeric" });', 'a sheet’s'],
    ['const lower = name.toLocaleLowerCase();', 'a name lowercased to compare'],
    ['const parts = new Intl.Segmenter(undefined, { granularity: "grapheme" });', 'letters'],
  ])('allows %s (%s)', (code) => {
    expect(problems(code)).toBe(0);
  });

  it('applies to product code, and not to tests', async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const selectorsFor = async (file: string) => {
      const rule = ((await eslint.calculateConfigForFile(file)) as Linter.Config).rules?.[
        'no-restricted-syntax'
      ];
      return Array.isArray(rule)
        ? rule.slice(1).map((entry) => (entry as { selector: string }).selector)
        : [];
    };
    const words = WORDS_SELECTORS.map((entry) => entry.selector);
    for (const file of [
      'src/app/feed/JobsHead.tsx',
      'src/entrypoints/job.content.ts',
      'src/documents/colours.ts',
      'src/letters/frame.ts',
    ]) {
      expect(await selectorsFor(file), file).toEqual(expect.arrayContaining(words));
    }
    const inTests = await selectorsFor('src/app/clock.test.ts');
    expect(inTests.filter((selector) => words.includes(selector))).toEqual([]);
  });
});
