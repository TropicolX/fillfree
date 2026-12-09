import { ESLint, Linter } from 'eslint';
import noUnsanitized from 'eslint-plugin-no-unsanitized';
import { resolve } from 'node:path';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { HTML_SELECTORS } from './html-rules.js';

const ROOT = resolve(import.meta.dirname, '..');

describe('the unsafe HTML rules', () => {
  const linter = new Linter({ configType: 'flat' });
  const config = [
    noUnsanitized.configs.recommended,
    {
      files: ['**/*.tsx'],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      rules: { 'no-restricted-syntax': ['error', ...HTML_SELECTORS] },
    },
  ] as Linter.Config[];
  const problems = (code: string) => linter.verify(code, config, { filename: 'View.tsx' }).length;

  it.each([
    ['element.innerHTML = answer;', 'HTML set from a value'],
    ["element.insertAdjacentHTML('beforeend', answer);", 'HTML inserted from a value'],
    ['const view = <div dangerouslySetInnerHTML={{ __html: answer }} />;', 'raw HTML in JSX'],
  ])('rejects %s (%s)', (code) => {
    expect(problems(code)).toBeGreaterThan(0);
  });

  it.each([
    ['element.textContent = answer;', 'text'],
    ['const view = <p>{answer}</p>;', 'text in JSX'],
  ])('allows %s (%s)', (code) => {
    expect(problems(code)).toBe(0);
  });

  it('apply to product source, code that runs in job sites included', async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const severity = (rule: unknown) => (Array.isArray(rule) ? rule[0] : rule) as unknown;
    for (const file of ['src/ui/components/Button.tsx', 'src/page/reader.ts']) {
      const config = (await eslint.calculateConfigForFile(file)) as Linter.Config;
      expect(severity(config.rules?.['no-unsanitized/property']), file).toBe(2);
      expect(severity(config.rules?.['no-unsanitized/method']), file).toBe(2);
      expect(JSON.stringify(config.rules?.['no-restricted-syntax']), file).toContain(
        'dangerouslySetInnerHTML',
      );
    }
  });
});
