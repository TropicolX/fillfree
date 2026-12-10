import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { AI_ERRORS } from './ai';
import { ERRORS, NAMED_ERRORS } from './errors';

/*
 * Every error fillfree shows takes its words from the table, with its code (SPEC 4.15). The words
 * of the source are read as TypeScript reads them, and a line that reads as a failure is an error
 * shown without an entry, unless it's in the table, is one of the lines below that only sound like
 * one, or is in a file still to move.
 */

const ROOT = resolve(import.meta.dirname, '../..');

/** What a failure says: something didn't happen, or couldn't. */
const FAILURE =
  /\b(couldn[’']t|could not|didn[’']t|wasn[’']t|isn[’']t working|went wrong|failed|can[’']t|cannot|unable|not working|turned down|no longer)\b/iu;

/**
 * Lines that read as a failure and aren't errors, each with why: a line asking the person to
 * change what they typed, a pause, or a way to report. They have no code.
 */
const NOT_ERRORS = new Map([
  [
    'I couldn’t find anything to keep in that. Say what you did and how it ended.',
    'asks them to tell more of the story (Stories)',
  ],
  [
    'Something not working? Tell the person who makes fillfree.',
    'Settings’ way to report a problem',
  ],
  [
    'Request … (…) wasn’t recorded: record again.',
    'the sample checks’ replay of recorded AI answers, which only tests run',
  ],
  ...[
    'Couldn’t reach it',
    'The request was turned down',
    'The model wasn’t found',
    'Its answer couldn’t be used',
    'Couldn’t run here',
    ', … didn’t go through',
  ].map((record) => [record, 'Settings’ Usage list, a record of what happened'] as const),
  [
    "… didn't accept this key. Check that the whole key was copied.",
    'a key refused on the field it was typed in asks them to change what they typed',
  ],
  [
    "This computer can't run it. fillfree checked for you.",
    'Chrome’s card on the AI step, saying the computer can’t run it before anything was asked of it',
  ],
  ['Add what wasn’t found', 'the profile step’s way to add what the resume didn’t have'],
  [
    "Couldn't read your resume",
    'the top bar’s line on the steps after the resume, a way back to where the error shows with its code',
  ],
  [
    "Couldn't read it",
    'the resume step’s note beside the file’s size, over the error and its code',
  ],
  [
    'Lead with one want, not a list: their own words if they wrote any, in their wording; else their mission or impact, by what they said it is about; else the pick that matters most. Fold in at most one other pick. Never drop what they said their mission or impact is about. If they picked a mission but didn’t say what it’s about, leave the mission out: a mission with no name reads as filler.',
    'part of the request to the AI that writes the why card’s draft, never shown',
  ],
  [
    'That’s every country, since you didn’t list one.',
    'says what an empty list of countries means on setup’s work rights step',
  ],
  [
    'fillfree can’t read this page yet.',
    'a page opened before fillfree was installed or updated: nothing failed, and loading it again is the way on',
  ],
  [
    'fillfree can’t work on … yet. That’s your call.',
    'the agent’s pause at a site fillfree may not use yet, asking them to allow it or not',
  ],
  [
    'fillfree pressed submit but can’t tell if it went. Check the page before you do anything else.',
    'the agent’s pause after a submit, a check on the page only they can do',
  ],
  [
    'Your profile, answers, jobs and applications, keys and sign-ins, and the sites you allowed. Deleting them can’t be undone.',
    'says what Settings’ “Delete all my data” deletes',
  ],
  ...[
    'A line on … is written for an AI. fillfree didn’t follow it:',
    'Lines on … are written for an AI. fillfree didn’t follow them:',
  ].map((lead) => [lead, 'leads lines found written for an AI on a page: nothing failed'] as const),
  [
    'fillfree didn’t read ….',
    'the why card’s site after they said no when the browser asked to allow it: their call',
  ],
  [
    'It’s fine if it went wrong. How you handled it is the point.',
    'the story card’s nudge to tell a story that went wrong',
  ],
  [
    'It didn’t work and I learned something',
    'a choice on the story card for how a story ended, in their voice',
  ],
  [
    'fillfree couldn’t use your AI’s version, so your words are as you wrote them.',
    'a tone fillfree’s check refused, their words kept as they wrote them: the check at work',
  ],
  [
    'fillfree can’t use the microphone. Allow it for fillfree in your browser’s settings, or type it.',
    'a microphone they blocked in the browser: theirs to change',
  ],
  ['Didn’t catch anything. Try again, or type it.', 'nothing said while it listened'],
  [
    'fillfree can’t use the microphone here yet. Allow it once in Settings, or type it.',
    'the side panel’s ask to allow the microphone once, from a page that can ask: a step',
  ],
]);

/**
 * Files whose errors aren't in the table yet. Each one moved comes off, and the test fails on a
 * file here with nothing left to move, so the list only shrinks.
 */
const STILL_TO_MOVE = [
  'src/agent/action.ts',
  'src/agent/driver.ts',
  'src/agent/loop.ts',
  'src/app/applications/QueueWays.tsx',
  'src/app/applications/queue-words.ts',
  'src/app/feed/ApplyAction.tsx',
  'src/app/feed/JobsPage.tsx',
  'src/app/feed/QueueAction.tsx',
  'src/entrypoints/gallery/main.tsx',
  'src/questions/made-up-people.ts',
  'src/questions/practice.ts',
  'src/questions/sample-cards.ts',
  'src/questions/sample-set.ts',
  'src/questions/sparks.ts',
  'src/questions/themes.ts',
  'src/queue/rules.ts',
  'src/resume/parse.ts',
  'src/writing/figures.ts',
  'src/writing/rewrite.ts',
  'src/writing/write.ts',
];

/** The source that ships: no tests, fixtures or type declarations. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/u.test(name) && !/\.test\.|\.fixture\.|\.d\.ts$/u.test(name) ? [full] : [];
  });
}

/**
 * Whether a string is thrown or logged: words for whoever reads the code, not the person. An
 * error's own message, given to `super` in its class, is one.
 */
function thrown(node: ts.Node): boolean {
  for (let up = node.parent; !ts.isSourceFile(up); up = up.parent) {
    if (ts.isThrowStatement(up)) return true;
    if (ts.isNewExpression(up) && up.expression.getText().endsWith('Error')) return true;
    if (ts.isCallExpression(up)) {
      const called = up.expression.getText();
      if (called.startsWith('console.') || called.startsWith('logger.')) return true;
      if (up.expression.kind === ts.SyntaxKind.SuperKeyword) return true;
    }
    if (ts.isBlock(up)) return false;
  }
  return false;
}

/** The lines in a file that read as a failure: strings and JSX text with a space in them. */
function failuresIn(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    let text: string | undefined;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node))
      text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('…');
    else if (ts.isJsxText(node)) text = node.text.replace(/\s+/gu, ' ').trim();
    if (text?.includes(' ') === true && FAILURE.test(text) && !thrown(node)) found.push(text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.filter((text) => !NOT_ERRORS.has(text));
}

describe('every error fillfree shows', () => {
  const shown = new Map(
    sources(join(ROOT, 'src'))
      .map((file) => [relative(ROOT, file), failuresIn(file)] as const)
      .filter(([file, found]) => !file.startsWith('src/errors/') && found.length > 0),
  );

  it('takes its words from the table, apart from the files still to move', () => {
    const outside = [...shown].filter(([file]) => !STILL_TO_MOVE.includes(file));
    expect(Object.fromEntries(outside)).toEqual({});
  });

  it('has no file on the list still to move that has nothing left to move', () => {
    expect(STILL_TO_MOVE.filter((file) => !shown.has(file))).toEqual([]);
  });

  it('has a code of its own in the tables, by where the cause is, and words of its own', () => {
    const entries = [
      ...Object.values(ERRORS),
      ...Object.values(NAMED_ERRORS).map(({ code, cause, words }) => ({
        code,
        cause,
        words: words('Harbour Ferries'),
      })),
    ];
    const named = Object.values(AI_ERRORS);
    for (const { code, cause } of [...entries, ...named]) {
      expect(code).toMatch(/^E[1-6]\d{2}$/u);
      expect(cause).not.toBe('');
    }
    for (const { words } of entries) expect(words).not.toBe('');
    const codes = [...entries, ...named].map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(entries.map(({ words }) => words)).size).toBe(entries.length);
  });
});
