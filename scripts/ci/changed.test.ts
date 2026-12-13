import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Check, changedFiles, filesFor, isShard, nodeTests, scope } from './changed';

const EVERY: readonly Check[] = ['format', 'lint', 'node', 'chromium', 'firefox'];

/** A change that only edited these files. */
const edited = (...files: string[]) => ({ touched: files, present: files });

/** The checks a change runs in full. */
const inFull = (...files: string[]) => EVERY.filter((check) => scope(check, edited(...files)).all);

describe('what runs every check in full', () => {
  it.each([
    'package.json',
    'pnpm-lock.yaml',
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    'scripts/ci/changed.ts',
    'tsconfig.json',
    'e2e/tsconfig.json',
  ])('%s', (file) => {
    expect(inFull('src/engine/classify.ts', file)).toEqual(EVERY);
  });

  it('but not for the totals Worker’s own package, which its job checks whole', () => {
    expect(
      inFull(
        'worker/package.json',
        'worker/pnpm-lock.yaml',
        'worker/tsconfig.json',
        'worker/vitest.config.ts',
        'worker/wrangler.jsonc',
      ),
    ).toEqual([]);
  });

  it('but not for what no check reads in .github', () => {
    expect(
      inFull(
        '.github/workflows/claude-code-review.yml',
        '.github/workflows/secret-scan.yml',
        '.github/ISSUE_TEMPLATE/bug-report.yml',
        '.github/FUNDING.yml',
      ),
    ).toEqual([]);
  });

  it('says which file made it', () => {
    expect(scope('lint', edited('README.md', 'pnpm-lock.yaml'))).toEqual({
      all: true,
      why: 'pnpm-lock.yaml',
    });
  });
});

describe('what runs one check in full', () => {
  it('Prettier, for its settings and what it ignores', () => {
    expect(inFull('.prettierrc.json')).toEqual(['format']);
    expect(inFull('.prettierignore')).toEqual(['format']);
  });

  it('ESLint, for its settings and the repo’s own rules, but not their tests', () => {
    expect(inFull('eslint.config.js')).toEqual(['lint']);
    expect(inFull('lint/html-rules.js')).toEqual(['lint']);
    expect(inFull('lint/html-rules.test.ts')).toEqual([]);
  });

  it('every Vitest project, for its settings and what every test file runs first', () => {
    const vitest = ['node', 'chromium', 'firefox'];
    expect(inFull('vitest.config.ts')).toEqual(vitest);
    expect(inFull('src/speech/browser-test-setup.ts')).toEqual(vitest);
    expect(inFull('src/ui/fonts.css')).toEqual(vitest);
  });

  it('the Node tests, for WXT’s settings, which its Vitest plugin loads, and what they import', () => {
    expect(inFull('wxt.config.ts')).toEqual(['node']);
    expect(inFull('scripts/build/zod-without-eval.ts')).toEqual(['node']);
    expect(inFull('scripts/build/zod-without-eval.test.ts')).toEqual([]);
    const config = readFileSync(resolve(import.meta.dirname, '../../wxt.config.ts'), 'utf8');
    const imported = [...config.matchAll(/from '\.\/([^']+)'/g)].map(
      ([, path]) => `${String(path)}.ts`,
    );
    expect(imported).toContain('src/permissions/hosts.ts');
    for (const file of imported) expect(inFull(file), file).toEqual(['node']);
  });

  it('the browsers, for their fonts and the resumes their tests read from disk', () => {
    expect(inFull('src/ui/browser-test-fonts.ts')).toEqual(['chromium', 'firefox']);
    expect(inFull('src/resume/fixtures/alex-rivera.pdf')).toEqual(['chromium', 'firefox']);
  });
});

describe('a change to the code or the docs', () => {
  it('runs no check in full', () => {
    expect(
      inFull(
        'README.md',
        'PRIVACY.md',
        'TRADEMARKS.md',
        'src/engine/classify.ts',
        'src/app/panel/AskCard.tsx',
        'src/ui/tokens.css',
        'e2e/queue.spec.ts',
        'scripts/notices/notices.ts',
      ),
    ).toEqual([]);
  });

  it('formats every changed file, and lints the scripts among them', () => {
    const changed = [
      'README.md',
      'src/engine/classify.ts',
      'src/app/panel/AskCard.tsx',
      'src/ui/tokens.css',
      'lint/html-rules.test.ts',
      'scripts/brand/outline-logo.mjs',
      'eslint-like.cjs',
      'src/resume/fixtures/alex-rivera.pdf',
    ];
    expect(filesFor('format', edited(...changed))).toEqual(changed);
    expect(filesFor('lint', edited(...changed))).toEqual([
      'src/engine/classify.ts',
      'src/app/panel/AskCard.tsx',
      'lint/html-rules.test.ts',
      'scripts/brand/outline-logo.mjs',
      'eslint-like.cjs',
    ]);
  });

  it('runs the Node tests it reaches and every one that reads from disk, each once', () => {
    expect(
      nodeTests(
        ['src/engine/classify.test.ts', 'src/brand-name.test.ts'],
        ['src/ui/tokens.test.ts', 'src/brand-name.test.ts'],
      ),
    ).toEqual(['src/brand-name.test.ts', 'src/engine/classify.test.ts', 'src/ui/tokens.test.ts']);
  });
});

describe('a change that deletes or renames files', () => {
  it('runs a check in full for a file it deleted, and checks only the files still there', () => {
    const gone = {
      touched: ['src/resume/fixtures/alex-rivera.pdf', 'src/a.ts'],
      present: ['src/a.ts'],
    };
    expect(scope('chromium', gone)).toEqual({
      all: true,
      why: 'src/resume/fixtures/alex-rivera.pdf',
    });
    expect(filesFor('format', gone)).toEqual(['src/a.ts']);
  });

  it('is read from git with deleted files and both sides of a rename', () => {
    const repo = mkdtempSync(join(tmpdir(), 'changed-test-'));
    const config = ['user.name=test', 'user.email=test@example.invalid', 'commit.gpgsign=false'];
    const git = (...args: string[]) =>
      execFileSync('git', [...config.flatMap((pair) => ['-c', pair]), ...args], {
        cwd: repo,
        stdio: 'ignore',
      });
    try {
      git('init', '-q');
      for (const file of ['kept.ts', 'gone.pdf', 'moved.ts']) writeFileSync(join(repo, file), file);
      git('add', '.');
      git('commit', '-q', '--no-verify', '-m', 'base');
      writeFileSync(join(repo, 'kept.ts'), 'changed');
      unlinkSync(join(repo, 'gone.pdf'));
      renameSync(join(repo, 'moved.ts'), join(repo, 'there.ts'));
      git('add', '-A');
      expect(changedFiles('HEAD', repo)).toEqual({
        touched: ['gone.pdf', 'kept.ts', 'moved.ts', 'there.ts'],
        present: ['kept.ts', 'there.ts'],
      });
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe('a part of a browser’s tests', () => {
  it('is one part of a whole, counted from one', () => {
    expect(['1/1', '1/3', '3/3', '10/12'].filter(isShard)).toEqual(['1/1', '1/3', '3/3', '10/12']);
  });

  it('is never a part past the whole, a part numbered nought, or anything else', () => {
    expect(
      ['4/3', '0/3', '1/0', '1/', '/3', '1/3/', '1-3', 'one/three', '', ' 1/3'].filter(isShard),
    ).toEqual([]);
  });
});
