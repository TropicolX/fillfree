import type { Profile } from '../../profiles/profile';
import type { TapQuestion, Tapped } from './TapCard';

/** The tap at the end of every how-you-work list (SPEC 4.14), and what it makes the draft say. */
export const NOT_REALLY = 'Not really';

/** What a tool is used for, where their AI hasn't suggested uses for the question. */
const USES = ['Day-to-day work', 'Planning', 'Reviews', 'Helping others'] as const;
const OFTEN = ['Every day', 'Most weeks', 'Now and then'] as const;

/** How they treat a way of working (SPEC 4.14's "how they treat it"), and what each makes the draft say. */
const TREATED = {
  'A firm rule': 'It’s a firm rule for me.',
  'A habit': 'It’s a habit for me.',
  'A starting point': 'It’s where I start.',
} as const;

/** The most tools the card offers. */
const MOST_TOOLS = 6;

/**
 * Words as compared: small letters and digits, and the marks in a tool's name ("C#", "Tide.app"),
 * but a full stop that ends a sentence is no part of a name ("…with Excel. How…").
 */
const plainOf = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .replace(/\.(?![a-z0-9])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Whether a question names a tool, as a word of its own and in any case, but where the resume
 * writes a one-word name with a capital, the question must too: an everyday word isn't taken for
 * it ("excel" for "Excel"), while "Seachart" is still "SeaChart" and "Tidelog" is "tidelog".
 */
const names = (question: string, tool: string): boolean => {
  const name = tool.trim();
  if (/\s/.test(name)) return ` ${plainOf(question)} `.includes(` ${plainOf(name)} `);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escaped})(?![\\p{L}\\p{N}])`, 'giu');
  const capital = /^\p{Lu}/u.test(name);
  return [...question.matchAll(found)].some(([, said = '']) => !capital || /^\p{Lu}/u.test(said));
};

/** Wording that asks about using something, which a question about a tool has. */
const ABOUT_USE =
  /\b(use|uses|using|used|tools?|software|apps?|platforms?|stack|work(ing)? with|experience with|familiar with)\b/i;

/**
 * The tools a how-you-work question asks about, as the card offers them: those on the resume it
 * names, then the resume's skills of the same kind, six at most. Only what the resume says: a
 * word with a capital may be a company or a sentence's start as well as a tool. None where it
 * names none, or doesn't ask about using something, and the card then asks about a way of
 * working.
 */
export function toolsAsked(question: string, profile: Profile | undefined): string[] {
  // A skill named in a question that doesn't ask about using something is a way of working
  // ("How do you run your crew briefings?"), not a tool.
  if (!ABOUT_USE.test(question)) return [];
  const skills = profile?.skills ?? [];
  const named = skills.filter(({ name }) => names(question, name));
  const kinds = new Set(named.map(({ category }) => category).filter((kind) => kind !== ''));
  const alike = skills.filter((skill) => !named.includes(skill) && kinds.has(skill.category));
  const seen = new Set<string>();
  return [...named, ...alike]
    .map(({ name }) => name)
    .filter((tool) => {
      const key = plainOf(tool);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MOST_TOOLS);
}

const choicesOf = (words: readonly string[]) =>
  [...words, NOT_REALLY].map((each) => ({ id: each, words: each }));

/** The how-you-work card's questions, and what its line asks for. */
export interface HowAsks {
  asks: TapQuestion[];
  lineLabel: string;
  /** What "Write it" says with nothing to write from, where no tap could make a draft. */
  emptyWords?: string;
}

/** What their AI suggests a person might do on a way-of-working question, and what for. */
export interface Ways {
  does: readonly string[];
  uses: readonly string[];
}

/**
 * The how-you-work card's tap questions (SPEC 4.14; DESIGN 6), which depend on what's asked about.
 * A tool on the resume: what they use, what for (their AI's taps for the question where it gave
 * some), and how often, then an example. A way of working: what they do and what for, where their
 * AI suggested them (`ways`), and how they treat it, then an example; without them, how they treat
 * it and the line, which says how they do it. Every list ends with "Not really".
 */
export function howAsks(
  question: string,
  profile: Profile | undefined,
  uses: readonly string[] = USES,
  ways?: Ways,
): HowAsks {
  const tools = toolsAsked(question, profile);
  if (tools.length === 0) {
    const treat: TapQuestion = {
      id: 'treat',
      prompt: 'How do you treat it?',
      choices: choicesOf(Object.keys(TREATED)),
      many: false,
    };
    if (ways === undefined || ways.does.length === 0) {
      return { asks: [treat], lineLabel: 'In a line, how you do it' };
    }
    return {
      asks: [
        { id: 'what', prompt: 'What do you do?', choices: choicesOf(ways.does), many: true },
        ...(ways.uses.length === 0
          ? []
          : [{ id: 'for', prompt: 'What for?', choices: choicesOf(ways.uses), many: true }]),
        treat,
      ],
      lineLabel: 'A real example (optional)',
    };
  }
  return {
    asks: [
      { id: 'what', prompt: 'What do you use?', choices: choicesOf(tools), many: true },
      { id: 'for', prompt: 'What for?', choices: choicesOf(uses), many: true },
      { id: 'often', prompt: 'How often?', choices: choicesOf(OFTEN), many: false },
    ],
    lineLabel: 'A real example (optional)',
  };
}

/** Words joined as a sentence lists them: "a", "a and b", "a, b and c". */
export const listed = (words: readonly string[]): string =>
  words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;

/**
 * Words as a sentence of their own in a draft: a full stop where they end without one, and a
 * capital where they start with a word typed all small ("mostly because…" after the view they
 * picked). A first word with a capital in it is theirs as they wrote it ("iPhone", "eBay").
 */
export const sentence = (words: string): string => {
  const ended = /[.!?…]$/.test(words) ? words : `${words}.`;
  return /^\p{Ll}[\p{Ll}'’-]*(?![\p{L}\d])/u.test(ended)
    ? ended.charAt(0).toUpperCase() + ended.slice(1)
    : ended;
};

/**
 * A tap's words inside a sentence: the first letter small ("Planning" in "for planning"), but not
 * where the first word is all capitals, an acronym or "I" ("VHF calls" stays as it is). "A" is
 * all capitals only by being one letter, so it's made small like any other word ("a ferry rescue
 * in fog").
 */
export const inSentence = (words: string): string => {
  const first = words.split(/\s/, 1)[0] ?? '';
  return first !== 'A' && first === first.toUpperCase()
    ? words
    : words.charAt(0).toLowerCase() + words.slice(1);
};

const isTreated = (words: string): words is keyof typeof TREATED => words in TREATED;

/**
 * The how-you-work draft, in code (SPEC 4.14). For a tool: what they use, how often and what for,
 * then their example. For a way of working: what they do and what for, then how they treat it,
 * then their example; with nothing they do tapped, their line, then how they treat it. "Not
 * really" for what they use or do, how often or how they treat it says so plainly and claims
 * nothing more than their own line; for what for, it leaves the use out. Empty where nothing was
 * tapped or said. `offered` is the tools the card offered, the first the question's own, for a
 * "Not really" to name: none for a way of working, whose taps are things done, not used.
 */
export function howDraft(tapped: Tapped, line: string, offered: readonly string[]): string {
  const pick = (id: string) => tapped[id] ?? [];
  const tools = pick('what').filter((tool) => tool !== NOT_REALLY);
  const uses = pick('for').filter((use) => use !== NOT_REALLY);
  const often = pick('often').filter((each) => each !== NOT_REALLY);
  const treat = pick('treat').find(isTreated);
  const said = line.trim() === '' ? [] : [sentence(line.trim())];
  const way = offered.length === 0;
  const named = way ? undefined : tools.length > 0 ? listed(tools) : offered[0];
  if ([pick('what'), pick('often'), pick('treat')].some((each) => each.includes(NOT_REALLY))) {
    // A way of working, not a tool, is something done rather than used.
    const plainly =
      named === undefined ? 'I haven’t done that much yet.' : `I haven’t used ${named} much yet.`;
    return [plainly, ...said].join(' ');
  }
  const treated = treat === undefined ? [] : [TREATED[treat]];
  if (way && tools.length === 0) return [...said, ...treated].join(' ');
  if (way) {
    // What they do, tapped under "what" as a tool they use is.
    const what = uses.length === 0 ? '' : `, for ${listed(uses.map(inSentence))}`;
    return [`I ${listed(tools.map(inSentence))}${what}.`, ...treated, ...said].join(' ');
  }
  if (tools.length + uses.length + often.length === 0) return said.join(' ');
  const how = often.length === 0 ? '' : ` ${inSentence(often[0] ?? '')}`;
  const what = uses.length === 0 ? '' : `, for ${listed(uses.map(inSentence))}`;
  return [`I use ${named ?? 'it'}${how}${what}.`, ...said].join(' ');
}
