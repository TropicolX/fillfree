import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { AI_ERRORS } from './ai';
import { ERRORS, NAMED_ERRORS, UNSAVED } from './errors';

/*
 * Every error fillfree shows takes its words from the table, with its code (SPEC 4.15). The words
 * of the source are read as TypeScript reads them, and a line that reads as a failure is an error
 * shown without an entry, unless it's in the table, is one of the lines below that only sound like
 * one, or is in a file whose words are never fillfree's own to the person.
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
  ...[
    'It opened, but fillfree couldn’t tell what’s what in it. Another copy may work, or type the basics.',
    'couldn’t read that one.',
    'Something went wrong as it was read or kept. Try it again, or type the basics.',
  ].map(
    (words) =>
      [words, 'setup’s resume step: what to do about a file, said with the table’s code'] as const,
  ),
  [
    'didn’t open.',
    'the welcome’s title over a backup that wasn’t restored, its reason from the table under it',
  ],
  [
    'Your resume’s fine. Your AI couldn’t read it this time.',
    'setup’s AI step: what fillfree read stays, and it’s read again once an AI connects',
  ],
  ...[
    'The yellow … what it wasn’t sure of.',
    'Yellow is what fillfree wasn’t sure of. Blue is what your AI filled in.',
  ].map((words) => [words, 'setup’s details step: what its marks mean'] as const),
  [
    'I couldn’t find anything to keep in that. Say what you did and how it ended.',
    'asks them to tell more of the story (Stories)',
  ],
  [
    'fillfree couldn’t find … on the job boards it reads.',
    'the Jobs page: no job board has a company of the name they looked for, and what to do instead',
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
    '… didn’t accept this key. Check that the whole key was copied.',
    'a key refused on the field it was typed in asks them to change what they typed',
  ],
  [
    'Startup Jobs didn’t accept this key. Check that the whole key was copied.',
    'the same, of a key for Startup Jobs',
  ],
  [
    'This computer can’t run it. fillfree checked for you.',
    'Chrome’s card on the AI step, saying the computer can’t run it before anything was asked of it',
  ],
  ...['OpenAI', 'OpenRouter'].map(
    (company) =>
      [
        `fillfree wasn’t given the go-ahead on ${company}’s page.`,
        'they said no on the company’s own page: nothing went wrong, so it’s calm and has no code',
      ] as const,
  ),
  ['Add what wasn’t found', 'the profile step’s way to add what the resume didn’t have'],
  [
    'Setup wasn’t sure of these when it read your resume. They’re on the highlighter below.',
    'the Profiles head pointing at the lines setup doubted, there to check',
  ],
  [
    'fillfree couldn’t find its … on the page.',
    'says what a job saved from its page didn’t show (the side panel’s saved job); it was saved',
  ],
  [
    'fillfree couldn’t read your resume.',
    'the line on setup’s steps after the resume, a way back to where the error shows with its code',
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
  ...[
    'A line in the posting is written for an AI. fillfree didn’t follow it:',
    'Lines in the posting are written for an AI. fillfree didn’t follow them:',
  ].map(
    (lead) =>
      [lead, 'leads lines found written for an AI in a job’s posting: nothing failed'] as const,
  ),
  ...[
    // The panel's sentence beside a form, up to the site's name.
    'You didn’t allow',
    'You didn’t allow ….',
    'You didn’t allow it.',
  ].map(
    (line) =>
      [
        line,
        'a site not read after they said no when the browser asked to allow it: their call',
      ] as const,
  ),
  [
    'You didn’t allow fillfree on …, so it stopped. Nothing was sent.',
    'the agent’s run after they said no when the browser asked to allow its site: their call',
  ],
  [
    'Skipped. You didn’t allow fillfree on ….',
    'a skipped job’s line after they said no when the browser asked to allow its site: their call',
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
    'It didn’t work, and I learned something.',
    'that choice as a story’s draft says it after their words, with no AI to write it',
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
  ...[
    "… can't be changed.",
    'it is no longer on the page',
    'it cannot be changed',
    'fillfree cannot fill this kind of field yet',
    'the page cannot be scrolled here',
    'this run cannot go to another page',
    "didn't take (…)",
  ].map((said) => [said, 'tells the agent’s model what came of what it did, never shown'] as const),
  [
    'Tell me about something that went wrong, and what you did about it.',
    'a practice question, asked to tell a story',
  ],
  ['Something went wrong, and you handled it', 'a spark to start a story from'],
  ['You picked up something you didn’t know', 'a story’s theme'],
  [
    'Our scanners went down for two nights in a month we’d promised no missed trailers. I went back to paper lists. We still didn’t miss one.',
    'a sample card’s made-up answer',
  ],
  [
    "Tell us about a time an obstacle you didn't see coming threatened a goal that mattered to you. What was the goal, what stood in the way, and what exactly did you do to recover? How did it turn out?",
    'a sample question, as a form asks it',
  ],
  [
    'LinkedIn jobs can’t be queued. They stay hands-on: open the job and fill it from the side panel.',
    'why a LinkedIn job stays out of the queue: a rule, said before anything is tried',
  ],
  ...['It wasn’t at the top', 'It wasn’t set as a heading'].map(
    (doubt) =>
      [doubt, 'why fillfree isn’t sure of the name on a resume, for them to check'] as const,
  ),
]);

/**
 * Files whose words are never fillfree's own to the person, each with why: what their AI is told,
 * made-up people's answers, and pages left out of release builds. A file with none comes off.
 */
const NEVER_SAID = new Map([
  ['src/entrypoints/gallery/main.tsx', 'the component gallery, for tests and screenshots only'],
  ['src/jobs/asked/asked.ts', 'the words people search for jobs in, read and never said'],
  ['src/questions/choices/at-a-desk.ts', 'what somebody can tap of a story of theirs'],
  ['src/questions/choices/by-theme.ts', 'what somebody can tap of a story of theirs'],
  ['src/questions/choices/for-anyone.ts', 'what somebody can tap of a story of theirs'],
  ['src/questions/choices/on-your-feet.ts', 'what somebody can tap of a story of theirs'],
  ['src/questions/choices/suggested.ts', 'what their AI is asked for'],
  ['src/questions/made-up-people.ts', 'made-up people’s stories and answers, for practice'],
  ['src/questions/steps-told.ts', 'phrases looked for in what somebody tells'],
  ['src/writing/examples.ts', 'answers their AI is shown, to learn how one is told'],
  ['src/writing/figures.ts', 'what their AI is told of the figures they didn’t confirm'],
  ['src/writing/from-taps.ts', 'what their AI is told of an answer from what they tapped'],
  ['src/writing/habits.ts', 'phrases looked for in an answer their AI wrote'],
  ['src/writing/made-up-words.ts', 'phrases looked for in an answer their AI wrote'],
  ['src/writing/rewrite.ts', 'what their AI is told when a sentence is written again'],
  ['src/writing/tapped/fit.ts', 'what their AI is told was wrong with its last two'],
  ['src/writing/tapped/tapped.ts', 'what their AI is told when it writes from what they tapped'],
  ['src/writing/telling/choose.ts', 'phrases looked for in an answer their AI wrote'],
  ['src/writing/telling/shapes.ts', 'what their AI is told of the order a story goes in'],
  ['src/writing/telling/tell.ts', 'what their AI is told was wrong with its last three'],
  ['src/writing/telling/telling.ts', 'what their AI is told when it tells a story'],
  ['src/writing/write.ts', 'what their AI is told when it writes an answer'],
]);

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

/** The characters JSX's entities stand for, as the person reads them: `&apos;` is an apostrophe. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  quot: '"',
  lt: '<',
  gt: '>',
};

/** An entity in JSX text: a named one, as `&apos;`, or a character's number, as `&#8217;` or `&#x2019;`. */
const ENTITY = /&(#x[\da-f]+|#\d+|[a-z]+);/giu;

/**
 * JSX text with its entities read, as TypeScript gives it with them as they're written. A named
 * one this doesn't know stays as it is, and the test below fails on it.
 */
const decoded = (text: string) =>
  text.replace(ENTITY, (whole, name: string) =>
    name.startsWith('#')
      ? String.fromCodePoint(Number(name.slice(1).replace(/^x/iu, '0x')))
      : (ENTITIES[name] ?? whole),
  );

/** The named entities in JSX text that `decoded` can't read, so the words can't be checked. */
const unreadIn = (text: string) =>
  [...text.matchAll(ENTITY)]
    .map(([whole, name]) => [whole, name ?? ''] as const)
    .filter(([, name]) => !name.startsWith('#') && ENTITIES[name] === undefined)
    .map(([whole]) => whole);

/** A word kept on one line (`<Whole>sign-ins</Whole>`), read as part of its sentence. */
const KEPT_WHOLE = /<Whole>([^<{]*)<\/Whole>/gu;

/**
 * The lines in a file that read as a failure, strings and JSX text with a space in them, and the
 * entities in its JSX text that can't be read.
 */
function failuresIn(file: string): { failures: string[]; unread: string[] } {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8').replace(KEPT_WHOLE, '$1'),
    ts.ScriptTarget.Latest,
    true,
  );
  const found: string[] = [];
  const unread: string[] = [];
  const visit = (node: ts.Node) => {
    let text: string | undefined;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node))
      text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('…');
    else if (ts.isJsxText(node)) {
      unread.push(...unreadIn(node.text));
      text = decoded(node.text.replace(/\s+/gu, ' ').trim());
    }
    if (text?.includes(' ') === true && FAILURE.test(text) && !thrown(node)) found.push(text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { failures: found.filter((text) => !NOT_ERRORS.has(text)), unread };
}

describe('every error fillfree shows', () => {
  const read = sources(join(ROOT, 'src')).map(
    (file) => [relative(ROOT, file), failuresIn(file)] as const,
  );
  const shown = new Map(
    read
      .map(([file, { failures }]) => [file, failures] as const)
      .filter(([file, found]) => !file.startsWith('src/errors/') && found.length > 0),
  );

  it('is read whole: no JSX text has an entity the check can’t read', () => {
    const unread = read.filter(([, { unread: entities }]) => entities.length > 0);
    expect(
      Object.fromEntries(unread.map(([file, { unread: entities }]) => [file, entities])),
    ).toEqual({});
  });

  it('takes its words from the table', () => {
    const outside = [...shown].filter(([file]) => !NEVER_SAID.has(file));
    expect(Object.fromEntries(outside)).toEqual({});
  });

  it('has no file on the list of words never said to them that has none to excuse', () => {
    expect([...NEVER_SAID.keys()].filter((file) => !shown.has(file))).toEqual([]);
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
      expect(code).toMatch(/^E[1-7]\d{2}$/u);
      expect(cause).not.toBe('');
    }
    for (const { words } of entries) expect(words).not.toBe('');
    const codes = [...entries, ...named].map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(entries.map(({ words }) => words)).size).toBe(entries.length);
  });

  it('says of each of fillfree’s own data whether it’s a write that failed, as its words do', () => {
    // What couldn't be read, shown, set as a file or copied; and a disk with no room, said already.
    const notAWrite =
      /couldn’t (?:read|show|count|look|clear|copy|get the note|make (?:the (?:PDF|Word)|your letter))|stopped working|didn’t load|If it still can’t|has no room/u;
    const own = [
      ...Object.values(ERRORS),
      ...Object.values(NAMED_ERRORS).map(({ code, words }) => ({ code, words: words('them') })),
    ].filter(({ code }) => /^E[17]/u.test(code));

    const writes = own.filter(({ words }) => !notAWrite.test(words)).map(({ code }) => code);
    // And the page's, the files' and the sites' own whose cause is, or can be, a write refused.
    const elsewhere = [
      ERRORS.personUnkept,
      ERRORS.personNotOff,
      ERRORS.companyUnkept,
      ERRORS.backupRead,
      ERRORS.resumeUnread,
      ERRORS.boardsUnreached,
    ].map(({ code }) => code);
    expect([...UNSAVED].toSorted()).toEqual([...writes, ...elsewhere].toSorted());
  });
});
