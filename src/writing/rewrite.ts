import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { numbersIn } from '../questions/facts';
import { languageOf, type Language } from '../questions/language';
import { claiming, claimsIn, claimsOf } from './claims';
import { OPENING_WORDS, opensLike, withOpening } from './openings';
import { isFromTaps, leavesUnsaid, setsApart } from './from-taps';
import { leftAsNow } from './still-there';
import {
  alsoTripped,
  LIST_MARKER,
  listsThree,
  rewritten,
  sentencesOf,
  tellTalesIn,
  type TellTale,
  type Tripped,
} from './tell-tales';
import { sayingOf, theirWords, type Answering } from './write';

/*
 * The sentences of a draft that tripped a tell-tale, rewritten (SPEC 4.14: "rewrites only the
 * sentences that tripped"): one light request for
 * them all, each rewrite taken only where code finds it says what the sentence did, and nothing
 * more, in a way that trips nothing; where it doesn't, code mends what it safely can.
 */

/** A rewrite for each sentence, in the order they were given. */
export const Rewrites = z.object({ sentences: z.array(z.string()) });
export type Rewrites = z.infer<typeof Rewrites>;

/** What a rewrite's sentences are from, as its request names the whole and the part. */
const OF_WORDS = {
  answer: { whole: 'an answer to a question on a job application', it: 'answer' },
  letter: { whole: 'a cover letter for a job', it: 'letter' },
  note: { whole: 'a short note to someone at a company they’re applying to', it: 'note' },
} as const;
export type RewriteOf = keyof typeof OF_WORDS;

/** What the request that rewrites tell-tale sentences asks, of an answer, a letter or a note. */
export function rewriteSystem(of: RewriteOf): string {
  const { whole, it } = OF_WORDS[of];
  return [
    `You rewrite single sentences from ${whole}, written in the applicant’s voice. Each sentence reads as if a machine wrote it, opens as another of their answers did, says they did more than they told fillfree, or tells a job they’ve left as if they’re still there, for the reason given beside it.`,
    `Rewrite each sentence so it no longer does that, and change nothing else: the same meaning, the same facts, numbers and names, the same claim, never a stronger one (if they helped, they helped), and the same person speaking, saying no more of their gender than the sentence does. Keep their words where you can, in plain everyday words as they would say them, in the language the ${it} is written in.`,
    'Each rewrite is one sentence about as long as the one it replaces. No buzzwords (passionate, leverage, fast-paced, thrive, synergy), no exclamation marks, no dashes, and no lists of three.',
    `The whole ${it} is given so you can see where each sentence sits, and where a sentence says they did more, what they told fillfree of what they did. Reply with one rewrite for each numbered sentence, in order.`,
  ].join(' ');
}

export const REWRITE_SYSTEM = rewriteSystem('answer');

/** What each reason asks of the rewrite, as the request says it. */
const WHY_WORDS: Readonly<Record<TellTale, string>> = {
  'a buzzword': 'a buzzword: say it in plain words',
  excited: 'says how excited they are: say what they want instead',
  'not only': '"not only… but also": say the two things plainly',
  'an exclamation mark': 'an exclamation mark: end it with a full stop',
  'a dash': 'a dash: use a comma, or make it two sentences',
  'a list of three':
    'a list of three, one of several: keep the two that matter most, or say it without a list',
  'an opening used before':
    'their answer to a question like this at another application opened the same way: begin it differently',
  'a stronger claim':
    'says they did more than they told fillfree: say what they did as their own words do, and no more strongly',
  'a job left, told as now':
    'tells a job they’ve left as if they’re still there: say what they did there in the past tense',
  'fillfree named':
    'names fillfree or what they tapped on it, which the employer never sees: say what drew them or what they did, not how they told fillfree',
  'one set apart':
    'sets one of the things they named above the others, which they never did: say only what they did with it',
  'more left unsaid':
    'tells the employer there’s something they haven’t said: leave that out, and keep the rest',
};

/**
 * Why a sentence tripped, as the request says it: an opening with the words not to begin with, and
 * a claim with the words that make it.
 */
function whyWords(why: TellTale, words: string, theirs: string): string {
  if (why === 'an opening used before') {
    return `${WHY_WORDS[why]}, not with "${words.split(/\s+/).slice(0, OPENING_WORDS).join(' ')}"`;
  }
  if (why === 'a stronger claim')
    return `${WHY_WORDS[why]}, not "${claimsOf(words, theirs).join('", "')}"`;
  return WHY_WORDS[why];
}

/**
 * The one light request that rewrites a draft's tripped sentences. `theirs` is what they gave the
 * request that wrote it, sent again only where a sentence claims more than it, so the rewrite can
 * say what they did as they said it. `of` is what the draft is: an answer, a cover letter or a
 * note.
 */
export function rewriteTask(
  draft: string,
  tripped: readonly Tripped[],
  theirs = '',
  of: RewriteOf = 'answer',
): Task<Rewrites> {
  const listed = tripped
    .map(
      ({ words, why }, at) =>
        `${String(at + 1)}. ${words}\n   Why: ${why.map((each) => whyWords(each, words, theirs)).join('; ')}.`,
    )
    .join('\n');
  const task = [
    tripped.length === 1
      ? 'Rewrite this sentence:'
      : `Rewrite these ${String(tripped.length)} sentences, each on its own:`,
    listed,
  ].join('\n');
  const claims = theirs !== '' && tripped.some(({ why }) => why.includes('a stronger claim'));
  const pages = [
    { source: `the whole ${OF_WORDS[of].it}, as written`, text: draft },
    ...(claims ? [{ source: 'what they told fillfree, of what they did', text: theirs }] : []),
  ];
  const size = pages.reduce((sum, { text }) => sum + text.length, listed.length);
  return {
    name: 'rewrite tell-tale sentences',
    needs: { structured: true, inputTokens: 400 + Math.ceil(size / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({ system: rewriteSystem(of), task, pages }),
        name: 'rewrites',
        schema: Rewrites,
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

/**
 * What code can mend itself of why a sentence tripped, where a rewrite isn't taken: an
 * exclamation mark made a full stop, and a dash a comma. Nothing else changes, so a lone spaced
 * dash in a sentence that tripped for its opening stays. A buzzword, a list of
 * three or an opening needs words only a writer can choose, so it's left as it was, for the person
 * to see on the card.
 */
export function mended(sentence: string, why: readonly TellTale[]): string {
  let words = sentence;
  if (why.includes('an exclamation mark')) {
    words = words.replace(/(\??)!+(?=["'”’)\]]*$)/, (_, asked: string) =>
      asked === '' ? '.' : asked,
    );
  }
  if (!why.includes('a dash')) return words;
  return words
    .replace(/\s*—\s*/g, ', ')
    .replace(/ [-–] /g, ', ')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*\./g, '.');
}

/** A sentence's words, without the punctuation round them. */
const plainWords = (text: string): string[] =>
  text
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '');

/** The names a sentence gives: its words with a capital, past the first, but "I" and "I'm". */
const namesIn = (sentence: string): string[] =>
  plainWords(sentence)
    .slice(1)
    .filter((word) => /^\p{Lu}/u.test(word) && !/^I(?:['’]\p{L}+)?$/u.test(word));

/** The fewest words a rewrite has, where its sentence has as many. */
const FEWEST_WORDS = 3;

/** A hyphen or en dash with a space each side, as a dash. */
const SPACED_DASH = / [-–] /;

/** A rewrite's words: trimmed, and without a bullet's marker, which its sentence keeps. */
const wordsOf = (rewrite: string): string => rewrite.trim().replace(LIST_MARKER, '');

/**
 * Whether a rewrite can stand for the sentence it replaces. `avoid` holds how their answers opened
 * elsewhere, where it's the answer's first sentence, and `taps` what they tapped, where the answer
 * is written from taps.
 */
function stands(
  rewrite: string,
  { words: sentence, why }: Tripped,
  theirs: string,
  avoid: readonly string[],
  language: Language | undefined,
  asked: string,
  taps: readonly string[],
): boolean {
  const words = wordsOf(rewrite);
  // In the answer's own language: one that reads as another isn't taken, whatever the request
  // asked, so no English sentence lands in a Spanish answer.
  const its = languageOf(words);
  if (language !== undefined && its !== undefined && its !== language) return false;
  if (words.length > sentence.length * 1.5 + 20) return false;
  // Not a fragment ("x"): three words at least, or as many as its sentence where it has fewer. A
  // padded sentence can rightly come back far shorter.
  if (plainWords(words).length < Math.min(FEWEST_WORDS, plainWords(sentence).length)) return false;
  // One sentence: not empty, not on two lines, and no stop inside it with more after.
  if (sentencesOf(words).length !== 1) return false;
  // Nothing it says that the sentence didn't: no number. Nor a claim stronger than the sentence's
  // or theirs: their own word for it may come back ("I built" for "I created").
  const said = numbersIn(sentence);
  if ([...numbersIn(words)].some((number) => !said.has(number))) return false;
  if (claimsIn(words, `${sentence}\n${theirs}`).length > 0) return false;
  // Nothing it drops that the sentence said: its numbers and its names.
  const kept = new Set([...numbersIn(words), ...plainWords(words)]);
  // "The one I use most" gives no number, and goes with what set it apart.
  if (why.includes('one set apart')) kept.add('1');
  if ([...said, ...namesIn(sentence)].some((each) => !kept.has(each))) return false;
  // Nothing that trips, alone or back in the answer: a spaced dash or a list of three counts only
  // where the answer has two or more, so a rewrite keeps one only where its sentence had it and
  // that isn't what tripped.
  if (SPACED_DASH.test(words) && (why.includes('a dash') || !SPACED_DASH.test(sentence)))
    return false;
  if (listsThree(words) && (why.includes('a list of three') || !listsThree(sentence))) return false;
  // The answer's first sentence opens unlike their answers elsewhere, whatever it tripped for.
  if (opensLike(words, avoid)) return false;
  // A claim beyond theirs is gone, whoever the rewrite says made it.
  if (why.includes('a stronger claim') && claimsIn(words, theirs).length > 0) return false;
  // Nor does it still set one apart, or say something's unsaid.
  if (why.includes('one set apart') && setsApart(words, taps, theirs)) return false;
  if (why.includes('more left unsaid') && leavesUnsaid(words)) return false;
  return tellTalesIn(words, theirs, asked).length === 0;
}

/**
 * The draft with each tripped sentence replaced by its rewrite where code takes it, mended where
 * it doesn't, and every other character as it was. `theirs` is what they gave the request,
 * `openings` how their answers to questions like it opened at other applications, `asked` the
 * employer's words, the question and its hint, and `taps` what they tapped, where that's what the
 * answer is written from.
 */
export function withRewrites(
  draft: string,
  tripped: readonly Tripped[],
  into: readonly string[] | undefined,
  theirs = '',
  openings: readonly string[] = [],
  asked = '',
  taps: readonly string[] = [],
): string {
  const first = sentencesOf(draft)[0]?.start;
  const language = languageOf(draft);
  return rewritten(
    draft,
    tripped,
    tripped.map((sentence, at) => {
      const rewrite = into?.[at];
      const avoid = sentence.start === first ? openings : [];
      return rewrite !== undefined &&
        stands(rewrite, sentence, theirs, avoid, language, asked, taps)
        ? wordsOf(rewrite)
        : mended(sentence.words, sentence.why);
    }),
  );
}

/** A request run on their AI as a draft's is: logged against its application, let go with it. */
export type Ask = <T>(task: Task<T>) => Promise<T>;

/** A story's facts they confirmed: one the model drew out and they haven't isn't theirs yet. */
const confirmed = ({ facts }: Answering['entry']): string[] =>
  facts.filter(({ confirmed: yes }) => yes).map(({ text }) => text);

/**
 * What they gave the request, whose words are theirs: their story or note and what they said for a
 * part, taps, facts, hooks,
 * with other people said as the request said them (`sayingOf`).
 */
export const theirsIn = (answering: Answering): string => {
  const { entry, ticked = [] } = answering;
  const theirs = [theirWords(answering), ...entry.taps, ...confirmed(entry), ...ticked].join('\n');
  return sayingOf(answering)(theirs);
};

/** Words as compared with theirs: one case, one kind of apostrophe, one space. */
const evened = (words: string): string =>
  words.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();

/** The sentences that tripped, with those only an answer from their taps trips for. */
function withTapsTripped(
  tripped: readonly Tripped[],
  draft: string,
  answering: Answering,
): Tripped[] {
  const { entry } = answering;
  const sentences = sentencesOf(draft);
  const apart = sentences.filter(({ words }) => setsApart(words, entry.taps, entry.words));
  return alsoTripped(
    alsoTripped(tripped, apart, 'one set apart'),
    sentences.filter(({ words }) => leavesUnsaid(words)),
    'more left unsaid',
  );
}

/**
 * A draft without its tell-tales (SPEC 4.14): where a sentence trips, one light request rewrites
 * those that do, and nothing is sent where none does; where the request fails, code mends them.
 * Its first sentence trips too where it opens as their answer to a question like it did at another
 * application. A sentence they wrote themselves, word for word, is theirs to keep, as their
 * buzzwords are, but not where it tells a job they've left as theirs now: the request says to
 * tell that in the past (`timingOf`).
 */
export async function withoutTellTales(
  draft: string,
  answering: Answering,
  ask: Ask,
): Promise<string> {
  const theirs = theirsIn(answering);
  const own = evened(theirs);
  const openings = answering.openings ?? [];
  // The employer's words: a word of fillfree's cards in them is theirs to use.
  const asked = [answering.question, answering.hint ?? ''].join('\n');
  const opened = withOpening(tellTalesIn(draft, theirs, asked), draft, openings);
  const claimed = alsoTripped(opened, claiming(draft, theirs), 'a stronger claim').filter(
    ({ words }) => !own.includes(evened(words)),
  );
  const left = alsoTripped(claimed, leftAsNow(draft, answering), 'a job left, told as now');
  const taps = isFromTaps(answering.entry) ? answering.entry.taps : [];
  const tripped = taps.length > 0 ? withTapsTripped(left, draft, answering) : left;
  if (tripped.length === 0) return draft;
  const rewrites = await ask(rewriteTask(draft, tripped, theirs)).catch(() => undefined);
  return withRewrites(draft, tripped, rewrites?.sentences, theirs, openings, asked, taps);
}
