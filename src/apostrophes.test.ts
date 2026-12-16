import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');

/** Where an apostrophe stays straight, and why. */
const KEPT: readonly { files: RegExp; why: string }[] = [
  { files: /^src\/questions\//u, why: 'patterns matched against a form’s own words' },
  { files: /^src\/letters\/asks-for-letter\.ts$/u, why: 'a pattern matched against a posting' },
  { files: /^src\/engine\/question-set/u, why: 'the practice employer’s form, in its own words' },
  { files: /^src\/writing\//u, why: 'instructions to the AI' },
  { files: /^src\/resume\/ai-fill\.ts$/u, why: 'instructions to the AI' },
  { files: /^src\/jobs\/search-page\.ts$/u, why: 'instructions to the AI' },
  { files: /^src\/app\/onboarding\/why-draft\.ts$/u, why: 'instructions to the AI' },
  { files: /^src\/agent\/(action|driver|loop|view)\.ts$/u, why: 'what the agent tells the AI' },
];

/**
 * A straight apostrophe before a letter, after a letter or a name put in (`${name}'s`), or JSX's
 * way of writing one.
 */
const STRAIGHT = /[A-Za-z}]'[A-Za-z]|&apos;/u;
/** JSX text right after a name put in (`{name}'s`) starts with it. */
const OPENS_STRAIGHT = /^'[A-Za-z]/u;

function files(path: string): string[] {
  const full = resolve(ROOT, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full).flatMap((name) => files(join(path, name)));
}

/** Each string a source file holds, whether it's JSX text, and the line it starts on. */
function strings(file: string): { words: string; jsx: boolean; line: number }[] {
  const text = readFileSync(resolve(ROOT, file), 'utf8');
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const found: { words: string; jsx: boolean; line: number }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateLiteralToken(node) ||
      ts.isJsxText(node)
    ) {
      const start = node.getStart(source);
      found.push({
        words: text.slice(start, node.getEnd()),
        jsx: ts.isJsxText(node),
        line: source.getLineAndCharacterOfPosition(start).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('an apostrophe in what fillfree says', () => {
  it('is the curled one (’), so a page never shows both kinds', () => {
    const wrong = files('src')
      .map((file) => relative(ROOT, file))
      .filter((file) => /\.tsx?$/u.test(file) && !/\.(test|fixture)\.tsx?$/u.test(file))
      .filter((file) => !KEPT.some(({ files: kept }) => kept.test(file)))
      .flatMap((file) =>
        strings(file)
          .filter(({ words, jsx }) => STRAIGHT.test(words) || (jsx && OPENS_STRAIGHT.test(words)))
          .map(({ line }) => `${file}:${String(line)}`),
      );
    expect(wrong).toEqual([]);
  });
});
