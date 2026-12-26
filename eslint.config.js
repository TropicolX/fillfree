// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import noUnsanitized from 'eslint-plugin-no-unsanitized';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { HTML_SELECTORS } from './lint/html-rules.js';
import { PAGE_FILES, PAGE_SELECTORS, SRC_SELECTORS } from './lint/page-rules.js';
import { TOKEN_SELECTORS } from './lint/token-rules.js';
import { WORDS_SELECTORS } from './lint/words-rules.js';

export default defineConfig(
  globalIgnores([
    '.output/',
    '.wxt/',
    'coverage/',
    'playwright-report/',
    'test-results/',
    'web-ext-artifacts/',
  ]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.browser },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], jsxA11y.flatConfigs.strict],
  },
  {
    // Product code logs only through the redacting logger, so keys and tokens never reach a console.
    // Dev scripts and tests may print.
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  {
    rules: {
      'object-shorthand': 'error',
      'prefer-template': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      // Leaving fields out of a copy with `const { id, ...rest } = record` is intended, not unused.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    // Product code runs in the browser. Node types are visible to the whole program (config files and
    // Vitest pull them in), so this rule is what keeps Node APIs out of the extension.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['process', 'Buffer', 'global', 'require', '__dirname', '__filename'].map((name) => ({
          name,
          message: 'Node globals do not exist in the extension.',
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [{ group: ['node:*'], message: 'Node modules do not exist in the extension.' }],
          paths: [
            {
              name: 'dexie',
              importNames: ['liveQuery'],
              message: 'Use readLive (src/app/live.ts): it can’t break a save beside it.',
            },
          ],
        },
      ],
      // Colours, type and spacing come from tokens.css (SPEC 5); lint/token-rules.test.ts proves it.
      // Days and counts say their language (lint/words-rules.js).
      'no-restricted-syntax': [
        'error',
        ...TOKEN_SELECTORS,
        ...SRC_SELECTORS,
        ...HTML_SELECTORS,
        ...WORDS_SELECTORS,
      ],
    },
  },
  {
    // Code that runs inside job sites must not give fillfree away (SPEC 2.6); lint/page-rules.test.ts
    // proves it. A later block replaces a rule's options, so the selectors above are repeated.
    files: PAGE_FILES,
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...TOKEN_SELECTORS,
        ...SRC_SELECTORS,
        ...HTML_SELECTORS,
        ...WORDS_SELECTORS,
        ...PAGE_SELECTORS,
      ],
    },
  },
  {
    // The colours documents print in: a resume is the person's, not fillfree's, and a PDF can't read
    // tokens.css, so they're values here, the one file in src that may hold them.
    files: ['src/documents/colours.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...SRC_SELECTORS, ...HTML_SELECTORS, ...WORDS_SELECTORS],
    },
  },
  {
    // The checks Firefox's add-on linter runs for unsafe HTML, run here on our own source. In the built
    // bundle they can't tell our code from React DOM's (lint/html-rules.test.ts says more).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    extends: [noUnsanitized.configs.recommended],
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The totals Worker is a package of its own, whose types are in its own node_modules, which
    // only its CI job installs. So it's linted here without types, and its job type-checks it.
    files: ['worker/**/*.ts'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  prettier,
);
