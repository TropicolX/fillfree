import { Linter } from 'eslint';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { TOKEN_SELECTORS } from './token-rules.js';

const ROOT = resolve(import.meta.dirname, '..');

describe('the ESLint token rules', () => {
  const linter = new Linter({ configType: 'flat' });
  const config = [
    {
      files: ['**/*.tsx'],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      rules: { 'no-restricted-syntax': ['error', ...TOKEN_SELECTORS] },
    },
  ] as Linter.Config[];
  const problems = (code: string) => linter.verify(code, config, { filename: 'Card.tsx' }).length;

  it.each([
    ["const ink = '#0e0f1a';", 'a hex colour'],
    ["const shadow = 'rgb(14 15 26 / 35%)';", 'a colour function'],
    ['const a = <div style={{ padding: 8 }} />;', 'a spacing number in a style'],
    ["const a = <div style={{ fontSize: '14px' }} />;", 'a font size in a style'],
    ['const a = <div style={{ margin: `${gap}px` }} />;', 'a spacing template in a style'],
    ['const a = <div style={{ borderTopLeftRadius: 12 }} />;', 'a radius longhand in a style'],
    ['const a = <div style={{ marginInlineStart: 8 }} />;', 'a logical margin in a style'],
    ['const a = <div style={{ padding: big ? 16 : 8 }} />;', 'raw spacing in a conditional'],
    ['const a = <div style={{ padding: open && 8 }} />;', 'raw spacing after &&'],
    ["const a = <div style={{ padding: big ? 'var(--space-4)' : '8px' }} />;", 'one raw branch'],
    [
      "const a = <div style={{ borderBottomColor: 'red' }} />;",
      'a border colour longhand in a style',
    ],
    ["const a = <svg><ellipse fill='#ffe45c' /></svg>;", 'a hex fill on an element'],
    ['const a = <svg><ellipse fill={`#ffe45c`} /></svg>;', 'a hex in a template literal'],
    ['const shadow = `rgb(${r} 15 26 / 35%)`;', 'a colour function in a template literal'],
    ["const edge = '1px solid #0e0f1a';", 'a hex inside a longer value'],
    ["const veil = '0 0 0 1px rgba(14, 15, 26, 0.35)';", 'a colour function inside a longer value'],
    ["element.style.setProperty('--x', `#0e0f1a`);", 'a hex set on a property in a template'],
  ])('rejects %s (%s)', (code) => {
    expect(problems(code)).toBeGreaterThanOrEqual(1);
  });

  it.each([
    ["const a = <div style={{ padding: 'var(--space-2)' }} />;", 'a token in a style'],
    ['const a = <div style={{ transform: `translateY(${y}px)` }} />;', 'a layout value'],
    ["const a = <ellipse fill='var(--logo-top)' />;", 'a token fill'],
    ["const a = <a href='#how'>how it works</a>;", 'an anchor link'],
    [
      'const a = <div style={{ padding: `var(--space-${step})` }} />;',
      'a token built in a template',
    ],
    [
      "const a = <div style={{ padding: size === 'big' ? 'var(--space-4)' : 'var(--space-2)' }} />;",
      'a token chosen by a condition',
    ],
    ['const a = <a href={`#${section}`}>more</a>;', 'an anchor built in a template'],
    ["const label = 'route #12 is ready';", 'a hash that is not a colour'],
  ])('allows %s (%s)', (code) => {
    expect(problems(code)).toBe(0);
  });
});

describe('the Stylelint token rules', () => {
  const rules = async (code: string, file = 'src/ui/components/card.module.css') => {
    const { results } = await stylelint.lint({
      code,
      codeFilename: resolve(ROOT, file),
      configFile: resolve(ROOT, 'stylelint.config.js'),
    });
    return results[0]?.warnings.map((warning) => warning.rule) ?? [];
  };

  it.each([
    ['.card { color: #0e0f1a; }', 'color-no-hex'],
    ['.card { color: red; }', 'color-named'],
    ['.card { background: rgb(14 15 26); }', 'function-disallowed-list'],
    ['.card { font-size: 14px; }', 'declaration-property-unit-allowed-list'],
    ['.card { padding: 8px 12px; }', 'declaration-property-unit-allowed-list'],
    ['.card { gap: 0.5rem; }', 'declaration-property-unit-allowed-list'],
    ['.card { border-radius: 12px; }', 'declaration-property-unit-allowed-list'],
    ['.card { border-top-left-radius: 12px; }', 'declaration-property-unit-allowed-list'],
    ['.card { border-start-start-radius: 0.5rem; }', 'declaration-property-unit-allowed-list'],
    ['.card { outline: none; }', 'declaration-property-value-disallowed-list'],
    ['.card { outline: 0; }', 'declaration-property-value-disallowed-list'],
    ['.card { outline-style: none; }', 'declaration-property-value-disallowed-list'],
  ])('rejects %s', async (code, rule) => {
    expect(await rules(code)).toContain(rule);
  });

  it('allows tokens', async () => {
    expect(
      await rules(
        '.card {\n  padding: var(--space-4);\n  color: var(--panel-text);\n  font: var(--type-body);\n  border-radius: var(--radius-card);\n}\n',
      ),
    ).toEqual([]);
  });

  it('lets a container hide its ring only with a reason', async () => {
    const hide = (comment: string) =>
      `.list {\n  /* stylelint-disable-next-line declaration-property-value-disallowed-list${comment} */\n  outline: none;\n}\n`;
    expect(await rules(hide(' -- focus is on an item'))).toEqual([]);
    expect(await rules(hide(''))).toEqual(['--report-descriptionless-disables']);
  });

  it('allows raw values in tokens.css only', async () => {
    expect(await rules(':root {\n  --panel: #ffffff;\n}\n', 'src/ui/tokens.css')).toEqual([]);
  });
});
