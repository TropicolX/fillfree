import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');
const SCRIPT = join(ROOT, 'scripts/ci/ignored-committed.sh');
const GITIGNORE = readFileSync(join(ROOT, '.gitignore'), 'utf8');

const repos: string[] = [];

afterEach(() => {
  for (const repo of repos.splice(0)) rmSync(repo, { recursive: true, force: true });
});

/** Runs git in `cwd`, without this machine's own ignore rules, and returns its status and output. */
function git(cwd: string, args: readonly string[]) {
  const { status, stdout } = spawnSync('git', ['-c', 'core.excludesFile=/dev/null', ...args], {
    cwd,
    encoding: 'utf8',
  });
  return { status, stdout };
}

/** A new repo holding only this repo's `.gitignore`, staged. */
function repoWithOurIgnores(): string {
  const repo = mkdtempSync(join(tmpdir(), 'ignored-committed-'));
  repos.push(repo);
  git(repo, ['init', '-q']);
  writeFileSync(join(repo, '.gitignore'), GITIGNORE);
  git(repo, ['add', '.gitignore']);
  return repo;
}

/** Writes each file into `repo` and stages it, with `git add -f` when `force`. */
function stage(repo: string, files: readonly string[], force = false): void {
  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), 'x\n');
  }
  git(repo, ['add', ...(force ? ['-f'] : []), '--', ...files]);
}

/** Which of `paths` this repo's `.gitignore` leaves out. */
function ignoredOf(paths: readonly string[]): string[] {
  const { stdout } = git(repoWithOurIgnores(), ['check-ignore', '--no-index', '--', ...paths]);
  return stdout.split('\n').filter(Boolean);
}

/** Runs the guard in `repo`. */
function guard(repo: string) {
  return spawnSync('sh', [SCRIPT], { cwd: repo, encoding: 'utf8' });
}

describe('.gitignore', () => {
  const NOTES = [
    'notes/NOTES.md',
    'SPEC.md',
    'DESIGN.md',
    'PLAN.md',
    'NOTES.md',
    'docs/notes/decisions.md',
    'design/reference/page.html',
  ];

  it('leaves out the notes’ paths', () => {
    expect(ignoredOf(NOTES)).toEqual(NOTES);
  });

  it('keeps the docs written for users, and folders of the same names deeper down', () => {
    const kept = [
      'README.md',
      'PRIVACY.md',
      'TELEMETRY.md',
      'TRADEMARKS.md',
      'CLAUDE.md',
      'src/ui/design/tokens.ts',
      'e2e/sites/docs/form.html',
      'src/notes/notes.ts',
    ];
    expect(ignoredOf(kept)).toEqual([]);
  });
});

describe('the guard', () => {
  it('passes when nothing .gitignore leaves out is committed', () => {
    const repo = repoWithOurIgnores();
    stage(repo, ['README.md', 'src/app.ts']);
    expect(guard(repo).status).toBe(0);
  });

  it('fails, naming them, when files .gitignore leaves out were added anyway', () => {
    const repo = repoWithOurIgnores();
    stage(repo, ['README.md']);
    stage(repo, ['SPEC.md', 'docs/notes/decisions.md', '.env'], true);
    const { status, stderr } = guard(repo);
    expect(status).toBe(1);
    expect(stderr.split('\n').filter(Boolean).slice(1).sort()).toEqual([
      '.env',
      'SPEC.md',
      'docs/notes/decisions.md',
    ]);
  });
});
