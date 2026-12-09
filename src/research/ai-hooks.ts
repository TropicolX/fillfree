import { z } from 'zod';
import { buildMessages, type PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { PostingPart } from '../boards/description';
import {
  HIRING,
  inAnswer,
  MOST_HOOKS,
  PAY,
  postingHooks,
  TO_SOMEONE,
  type Hook,
  type HookSource,
} from './hooks';

/*
 * Hooks for a "why us" answer from the person's AI (SPEC 4.14: "Every hook shows where it
 * came from, and code checks that it appears in the text fillfree fetched"). Their AI reads the
 * posting, gives each hook in a few words and copies the passage it's from; code keeps a hook only
 * where that passage is in the posting word for word and every figure and name in its words is in
 * the passage. With no AI, or no hook kept, the hooks code finds (`postingHooks`).
 */

/** The hooks the model gave. Plain, as strict structured outputs want: code holds them. */
export const ModelHooks = z.object({
  hooks: z.array(z.object({ words: z.string(), passage: z.string() })),
});
export type ModelHooks = z.infer<typeof ModelHooks>;

/** What their AI is asked to pick, from a posting or a company's own site. */
const PICK =
  'pick the things about the company a person could honestly say ' +
  'drew them to it: what it makes or does, its mission, how it works, how it treats its ' +
  'people. Give each in a few words, twelve at most, that could follow "What stands out to me ' +
  'is", such as "the four-day week" or "ferries that keep 12 islands connected", never in the ' +
  'company’s own voice ("we", "our") or spoken to the reader ("you", "your"). Copy the passage ' +
  'each comes from exactly as written, a sentence or part of one, and never change it.';
const SYSTEM =
  `You read a job posting and ${PICK} Leave ` +
  'out the job’s duties and requirements, hiring and interviews, the pay, legal statements, ' +
  'and anything the posting doesn’t say. Give at most six, or none.';
const SITE_SYSTEM =
  `You read pages of a company’s own website and ${PICK} Leave out its jobs and hiring, its ` +
  'prices and offers to customers, legal statements, and anything the pages don’t say. Give at ' +
  'most six, or none.';
const SEARCH_SYSTEM =
  `You read passages a web search quoted from pages about a company and ${PICK} Leave out its ` +
  'jobs and hiring, its prices and offers to customers, its money and deals, legal statements, ' +
  'and anything the passages don’t say. Give at most six, or none.';

/** The most characters of a posting sent to the model: a longer one is cut there. */
export const MOST_TEXT = 12_000;
/** A hook's words: a few, as a chip holds them. */
const MOST_WORDS = 12;
/** A passage this short could be found anywhere, so it proves nothing. */
const FEWEST_PASSAGE_WORDS = 3;
/**
 * Words that speak as the company or the person, which a hook said to the company can't, as it
 * can't speak to someone (`TO_SOMEONE`): "your" in an answer would be the company's.
 */
const FIRST_PERSON = /\b(?:[Ww]e|[Oo]urs?|us|I|[Mm]y|me)\b/;

/** A posting's words as read: each heading once, where it starts, and each line under it. */
export function postingText(parts: readonly PostingPart[]): string {
  const said: string[] = [];
  let above: readonly string[] = [];
  for (const { headings, lines } of parts) {
    const from = headings.findIndex((heading, at) => above[at] !== heading);
    said.push(...(from < 0 ? [] : headings.slice(from)), ...lines);
    above = headings;
  }
  return said.join('\n');
}

/** One request for hooks, with the pages it reads as data, each in a marked block. */
function hooksRequest(
  name: string,
  system: string,
  task: string,
  pages: readonly PageText[],
): Task<ModelHooks> {
  const sent = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name,
    needs: { structured: true, inputTokens: 300 + Math.ceil(sent / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system, task, pages }),
        name: 'company_hooks',
        schema: ModelHooks,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** The one request for the hooks in a posting, which goes as data in a marked block. */
export const hooksTask = (text: string): Task<ModelHooks> =>
  hooksRequest(
    'find company hooks',
    SYSTEM,
    'Pick the things in the posting above a person could say drew them to the company.',
    [{ source: 'job posting', text: text.slice(0, MOST_TEXT) }],
  );

/**
 * The one request for the hooks on pages of the company's own site, each page as data in its own
 * marked block under its address, as it was read (`readSite` cuts a long one).
 */
export const siteHooksTask = (pages: readonly PageText[]): Task<ModelHooks> =>
  hooksRequest(
    'find company hooks on their site',
    SITE_SYSTEM,
    'Pick the things in the pages above a person could say drew them to the company.',
    pages,
  );

/**
 * The one request for the hooks in what a web search quoted from the pages it cites, each page's
 * passages as data in their own marked block under its address (`searchCompany`).
 */
export const searchHooksTask = (pages: readonly PageText[]): Task<ModelHooks> =>
  hooksRequest(
    'find company hooks in a web search',
    SEARCH_SYSTEM,
    'Pick the things in the passages above a person could say drew them to the company.',
    pages,
  );

/** Text on one line, each run of spaces one space. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Text as compared: one case, and one kind of quote and of dash, each a character as before. */
const compared = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-');
/** One key for a hook's words, however they're spaced, cased, quoted or dashed: it's one hook. */
export const hookKey = (words: string) => compared(flat(words));

/**
 * What in a hook's words must come from its passage: every figure, and every word with a capital
 * past the first, which names something (a place, a product, the company).
 */
const claims = (words: string): string[] =>
  words.split(' ').flatMap((word, index) => {
    const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (/\p{N}/u.test(bare)) return [bare];
    return index > 0 && /^\p{Lu}/u.test(bare) ? [bare] : [];
  });

/** Whether a figure or a name is in a passage as a whole word: "12" isn't in "120". */
const within = (passage: string, claim: string) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])${claim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`,
    'u',
  ).test(passage);

/**
 * The model's hooks fillfree can stand behind, each with its passage as the posting has it: a few
 * words, not in the company's voice or the person's nor spoken to someone, and not about hiring; a
 * passage of a few words or more found word for word in what was sent (spacing, case, curly quotes
 * and dashes aside), with every figure and name in the words; never the pay; each once,
 * `MOST_HOOKS` at most. The rest are dropped. A kept hook is said in an answer as its words are,
 * after "What stands out to me is" (`inAnswer`); `board` is the employer's name on its board, and
 * `origin` where the text is: the posting, or a page of their site.
 */
export function checkedHooks(
  found: ModelHooks['hooks'],
  text: string,
  board: string,
  origin: HookSource = { source: 'posting' },
): Hook[] {
  const posting = flat(text.slice(0, MOST_TEXT));
  const lower = compared(posting);
  const seen = new Set<string>();
  const kept: Hook[] = [];
  for (const { words, passage } of found) {
    const said = flat(words);
    const from = compared(flat(passage));
    const key = hookKey(words);
    const at = lower.indexOf(from);
    const theirs = posting.slice(at, at + from.length);
    // Not in the posting, or there but where a change of case changed its length: dropped.
    if (at < 0 || compared(theirs) !== from || from.split(' ').length < FEWEST_PASSAGE_WORDS) {
      continue;
    }
    if (said === '' || said.split(' ').length > MOST_WORDS || seen.has(key)) continue;
    if ([FIRST_PERSON, TO_SOMEONE, HIRING, PAY].some((left) => left.test(said))) continue;
    if (PAY.test(theirs)) continue;
    if (!claims(said).every((claim) => within(from, compared(claim)))) continue;
    seen.add(key);
    kept.push({ words: said, said: inAnswer(said, board), passage: theirs, ...origin });
    if (kept.length === MOST_HOOKS) break;
  }
  return kept;
}

/**
 * The hooks in a posting: their AI's (`ask` runs the request), checked against the posting, where
 * it kept any; else the hooks code finds, as with no AI. `board` is the employer's name on its
 * board.
 */
export async function hooksFor(
  parts: readonly PostingPart[],
  board: string,
  ask: (task: Task<ModelHooks>) => Promise<ModelHooks>,
): Promise<Hook[]> {
  const text = postingText(parts);
  const found = text === '' ? undefined : await ask(hooksTask(text)).catch(() => undefined);
  const kept = found === undefined ? [] : checkedHooks(found.hooks, text, board);
  return kept.length > 0 ? kept : postingHooks(parts, board);
}

/**
 * Their AI's hooks that fillfree can stand behind (`checkedHooks`), each on the first page its
 * passage is on: in the order their AI gave them, each once, as `checkedHooks` tells one hook
 * from another (`hookKey`), `MOST_HOOKS` at most. `origin` says where a page is from: a company's
 * site, or a web search.
 */
export function hooksOnPages(
  found: ModelHooks['hooks'],
  pages: readonly PageText[],
  board: string,
  origin: (page: string) => HookSource,
): Hook[] {
  const onPages = pages.flatMap(({ source, text }) =>
    checkedHooks(found, text, board, origin(source)),
  );
  const hooks: Hook[] = [];
  const offered = new Set<string>();
  for (const { words } of found) {
    const key = hookKey(words);
    const hook = onPages.find((each) => hookKey(each.words) === key);
    if (hook === undefined || offered.has(key)) continue;
    offered.add(key);
    hooks.push(hook);
    if (hooks.length === MOST_HOOKS) break;
  }
  return hooks;
}
