// What a CI check runs on a pull request: the files the change touched, or everything when the
// change touches what the check itself reads (its settings, the packages, CI). Main runs every check
// in full after each merge, which also catches what a check of only the changed files can't see: a
// typed lint rule failing in a file the change didn't touch, through one it did.
//
// Run: pnpm ci:changed <format | lint | node | chromium | firefox> [--base <ref>] [--shard <i/n>]
//   [--plan]
// On a pull request (GITHUB_EVENT_NAME), the base is the commit it merges onto, HEAD^1. Without one,
// the check runs in full. --shard runs one part of a browser's tests, as Vitest splits them, so
// several runners share them. --plan only says whether there's anything to run, as `run=true` or
// `run=false` in GITHUB_OUTPUT, so a browser job with nothing to run doesn't install its browser.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Check = 'format' | 'lint' | 'node' | 'chromium' | 'firefox';

const CHECKS: readonly Check[] = ['format', 'lint', 'node', 'chromium', 'firefox'];

/**
 * Changes that run every check in full: the packages, TypeScript's settings and CI itself (its
 * workflow and the steps its jobs share), but not the rest of `.github`, which no check reads. The
 * totals Worker's own package, settings and lockfile aren't among them: its job checks it whole.
 */
const EVERY_CHECK = [
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^\.github\/(?:workflows\/ci\.yml$|actions\/)/,
  /^scripts\/ci\//,
  /^(?:e2e\/)?tsconfig[^/]*\.json$/,
];

/** Vitest's settings, what they import, and what every test file runs first. */
const VITEST = [
  /^vitest\.config\.ts$/,
  /^scripts\/test\/(?!.*\.test\.ts$)/,
  /^src\/speech\/browser-test-setup\.ts$/,
  /^src\/ui\/fonts\.css$/,
];

/**
 * WXT's settings, which its Vitest plugin loads for every Node test, and what they import (the
 * build's plugins, the icons, the sites the manifest asks for). `changed.test.ts` holds this to
 * `wxt.config.ts`'s imports.
 */
const WXT = [
  /^wxt\.config\.ts$/,
  /^scripts\/brand\/render-icons\.ts$/,
  /^scripts\/build\/(?!.*\.test\.ts$)/,
  /^src\/ai\/desktop\/offered\.ts$/,
  /^src\/permissions\/hosts\.ts$/,
];

/** Changes that run one check in full, as the check reads them whatever else changed. */
const IN_FULL: Readonly<Record<Check, readonly RegExp[]>> = {
  format: [/^\.prettierrc/, /^\.prettierignore$/],
  lint: [/^eslint\.config\.js$/, /^lint\/(?!.*\.test\.ts$)/],
  node: [...VITEST, ...WXT],
  // The resume tests read the fixtures from disk, which Vitest's import graph can't see.
  chromium: [...VITEST, /^src\/ui\/browser-test-fonts\.ts$/, /^src\/resume\/fixtures\//],
  firefox: [...VITEST, /^src\/ui\/browser-test-fonts\.ts$/, /^src\/resume\/fixtures\//],
};

/** What ESLint reads: the files `eslint .` would. */
const LINTED = /\.(c|m)?(j|t)sx?$/;

/**
 * The files a change touched: every path, deleted ones and both sides of a rename included, which
 * decide what runs in full; and those still there, which the checks read.
 */
export interface Changed {
  readonly touched: readonly string[];
  readonly present: readonly string[];
}

export type Scope = { readonly all: true; readonly why: string } | { readonly all: false };

/** Whether a check runs in full for a change, and if so, the file that makes it. */
export function scope(check: Check, { touched }: Changed): Scope {
  const rules = [...EVERY_CHECK, ...IN_FULL[check]];
  const why = touched.find((file) => rules.some((rule) => rule.test(file)));
  return why === undefined ? { all: false } : { all: true, why };
}

/** The files a file check reads: every changed one for Prettier, the scripts for ESLint. */
export function filesFor(check: 'format' | 'lint', { present }: Changed): string[] {
  return check === 'lint' ? present.filter((file) => LINTED.test(file)) : [...present];
}

/**
 * The Node test files to run: those Vitest finds the change reaches through imports, and every one
 * that reads files from disk, as it can depend on any file. Each once, in order.
 */
export function nodeTests(reached: readonly string[], fromDisk: readonly string[]): string[] {
  return [...new Set([...reached, ...fromDisk])].sort();
}

/** Whether `--shard` names one part of a whole, as `2/3`: the second of three. */
export function isShard(value: string): boolean {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  return match !== null && Number(match[1]) <= Number(match[2]);
}

const ROOT = resolve(import.meta.dirname, '../..');

function git(args: readonly string[], cwd = ROOT): string[] {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** The files changed since `base`. */
export function changedFiles(base: string, cwd = ROOT): Changed {
  const diff = ['diff', '--name-only', '--no-renames', base];
  return { touched: git(diff, cwd), present: git([...diff, '--diff-filter=d'], cwd) };
}

/** Runs a command in the repo, and exits with its status if it fails. */
function run(command: string, args: readonly string[]): void {
  console.log(`$ ${[command, ...args].join(' ')}`);
  const { status } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

const PROJECT: Readonly<Record<'node' | 'chromium' | 'firefox', string>> = {
  // Both Node projects: the files that share a module graph and those isolated (`vitest.config.ts`).
  node: 'node*',
  chromium: 'browser (chromium)',
  firefox: 'browser (firefox)',
};

/**
 * The test files of a Vitest project the change reaches through imports, from the repo's root, or
 * those of them in a shard.
 */
function reachedTests(project: string, base: string, shard: readonly string[] = []): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'changed-'));
  try {
    const out = join(dir, 'list.json');
    // Vitest refuses a shard of fewer files than there are shards unless told none is fine, and a
    // change that reaches one file leaves two of three shards with none.
    const part = shard.length > 0 ? [...shard, '--passWithNoTests'] : [];
    const args = [
      'vitest',
      'list',
      '--project',
      project,
      '--changed',
      base,
      '--filesOnly',
      ...part,
    ];
    execFileSync('pnpm', ['exec', ...args, `--json=${out}`], { cwd: ROOT, stdio: 'inherit' });
    const listed = JSON.parse(readFileSync(out, 'utf8')) as { file: string }[];
    return listed.map(({ file }) => relative(ROOT, file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The Node project's test files that read files from disk, found by what they import. */
function diskTests(): string[] {
  const tests = ['*.test.ts', '*.test.tsx', ':!*.browser.test.ts', ':!*.live.test.ts', ':!e2e/'];
  return git(['grep', '-l', '-E', "from 'node:fs(/promises)?'", '--', ...tests]);
}

/**
 * What the check would run, as `pnpm` arguments, or nothing. In full, as `pnpm check` runs it, or
 * a browser's shard of that. A pull request's shard is the files Vitest lists for it, so a shard
 * that holds none of the files the change reaches runs nothing.
 */
function planned(
  check: Check,
  base: string | undefined,
  shard: string | undefined,
): readonly string[] | undefined {
  const vitest = (project: string) => ['exec', 'vitest', 'run', '--project', project];
  const part = shard === undefined ? [] : [`--shard=${shard}`];
  const full: Readonly<Record<Check, readonly string[]>> = {
    format: ['format:check'],
    lint: ['lint'],
    node: vitest(PROJECT.node),
    chromium: [...vitest(PROJECT.chromium), ...part],
    firefox: [...vitest(PROJECT.firefox), ...part],
  };
  if (base === undefined) return full[check];
  const changed = changedFiles(base);
  const decided = scope(check, changed);
  if (decided.all) {
    console.log(`${check}: everything, as ${decided.why} changed`);
    return full[check];
  }
  let files: string[];
  if (check === 'format' || check === 'lint') files = filesFor(check, changed);
  else if (check === 'node') files = nodeTests(reachedTests(PROJECT.node, base), diskTests());
  else files = reachedTests(PROJECT[check], base, part);
  const count = String(changed.touched.length);
  console.log(`${check}: ${String(files.length)} files, of ${count} changed`);
  if (files.length === 0) return undefined;
  const some: Readonly<Record<Check, readonly string[]>> = {
    format: ['exec', 'prettier', '--check', '--ignore-unknown', ...files],
    lint: ['lint:files', '--no-warn-ignored', ...files],
    node: [...full.node, ...files],
    chromium: [...vitest(PROJECT.chromium), ...files],
    firefox: [...vitest(PROJECT.firefox), ...files],
  };
  return some[check];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [check, ...rest] = process.argv.slice(2);
  if (!CHECKS.includes(check as Check)) {
    console.error(`Which check? One of: ${CHECKS.join(', ')}`);
    process.exit(2);
  }
  const at = rest.indexOf('--base');
  const base =
    at >= 0
      ? rest[at + 1]
      : process.env['GITHUB_EVENT_NAME'] === 'pull_request'
        ? 'HEAD^1'
        : undefined;
  const shardAt = rest.indexOf('--shard');
  const shard = shardAt >= 0 ? (rest[shardAt + 1] ?? '') : undefined;
  if (shard !== undefined && (!isShard(shard) || (check !== 'chromium' && check !== 'firefox'))) {
    console.error(`--shard is for a browser's tests, and names a part of them, as 2/3`);
    process.exit(2);
  }
  const args = planned(check as Check, base, shard);
  if (rest.includes('--plan')) {
    const output = process.env['GITHUB_OUTPUT'];
    const line = `run=${String(args !== undefined)}\n`;
    if (output) appendFileSync(output, line);
    else process.stdout.write(line);
  } else if (args !== undefined) {
    run('pnpm', args);
  }
}
