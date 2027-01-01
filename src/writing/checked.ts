import { numbersIn } from '../questions/facts';
import { figuresGiven, namesBeyond, toldIn } from './given';
import { hasGeneralSums, hasUnconfirmed, withoutPointingBack, withoutSizes } from './figures';
import { partsLeftOut } from '../questions/parts';
import { brokenBy, isBulleted, wordsIn, type Broken } from '../questions/rules';
import { askedOf, sayingElse, sentOf, writeTask, type Answering, type ModelAnswer } from './write';
import { claiming } from './claims';
import { withoutLetter } from './as-a-letter';
import { leftAsNow } from './still-there';
import { theirsIn, withoutTellTales, type Ask } from './rewrite';
import { answerTapped, type AnswerFrom } from './tapped/answer';
import { givenAt, type TappedStep } from './tapped/tapped';
import { tellsStory, tellStory } from './telling/tell';

/*
 * A draft as code takes it (SPEC 4.14, with 2.4: enforced in code, not prompts): a passage for
 * every part of the question, as plain text, shaped as an answer and not a letter, a list only
 * where the question asks for one, and no figure the person never gave.
 */

/** Why a draft isn't taken. */
export type Refusal =
  /** A part of the question has nothing written for it. */
  | 'a part left out'
  /** Nothing is left once a letter's greeting, opening and sign-off are taken off. */
  | 'only a letter'
  /** A list, where the question doesn't ask for bullet points. */
  | 'a list'
  /** A number they never gave. */
  | 'a figure they never gave'
  /** A claim of theirs stronger than they made, still there once its sentence was rewritten. */
  | 'a claim stronger than theirs'
  /** A job they've left, told as theirs now, still so once its sentence was rewritten. */
  | 'a job left, told as now'
  /** Their AI says the story doesn't answer the question, where it was asked (`asksFit`). */
  | 'not an answer to it'
  /** In a tone (SPEC 2.4's "brief and positive"), more words than their own answer has. */
  | 'longer than theirs'
  /** In a tone, a name their answer and the question don't give: a place, an employer, a person. */
  | 'a name they never gave'
  /** Words in brackets left for them to fill: "[your role]", "[Aquí falta un reto…]". */
  | 'a gap left for them'
  /** A story told three ways, twice, with none that's true, theirs and fit to send. */
  | 'none good enough';

/** What a draft is where their AI says its story doesn't answer the question. */
const NOT_AN_ANSWER: Checked = { ok: false, why: 'not an answer to it' };

export type Checked =
  /**
   * Its words and the question's rules it breaks, for the card to say. A story's has the shape it
   * was told in, for the next to have another, and the parts of the question that nothing they gave
   * answers, which are theirs to add.
   */
  | { ok: true; words: string; broken: Broken[]; shape?: string; left?: readonly string[] }
  | { ok: false; why: Refusal };

/**
 * A passage as plain text: no bold, its spaces as one, and no quotes round the whole of it. Bold is
 * a pair of "**" round words, so "**kwargs" and "__init__" in an answer stay as they are.
 */
function plain(passage: string): string {
  const text = passage
    .replace(/\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*/g, '$1')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.replace(/^["“]([^"“”]*)["”]$/, '$1').trim();
}

/** List markers aren't figures: "2." starting a point says nothing of the story. */
const withoutMarkers = (text: string) => text.replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '');

/**
 * The model's answer as code takes it: each passage plain, a letter's start and end taken off,
 * and joined by a blank line, with the rules it breaks; or, with why, not taken. "One" isn't
 * held to what they gave: it's too common a word ("one night") to be a claim.
 */
export function checkedAnswer({ parts }: ModelAnswer, answering: Answering): Checked {
  const asked = askedOf(answering);
  // More passages than parts go on the last, as a model may write a part in paragraphs: none is
  // dropped.
  const last = Math.max(asked.parts.length - 1, 0);
  const written = (
    parts.length > asked.parts.length
      ? [...parts.slice(0, last), parts.slice(last).join('\n\n')]
      : parts
  ).map(plain);
  if (written.length < asked.parts.length || partsLeftOut(asked.parts, written).length > 0) {
    return { ok: false, why: 'a part left out' };
  }
  const passages = withoutLetter(written);
  if (partsLeftOut(asked.parts, passages).length > 0) return { ok: false, why: 'only a letter' };
  const bullets = asked.rules.some(({ kind }) => kind === 'bullets');
  if (!bullets && passages.some(isBulleted)) return { ok: false, why: 'a list' };
  const words = passages.join('\n\n');
  // A sum made general copied as it was sent ("[a sum in …]") never reaches a form.
  if (hasGeneralSums(words) || hasUnconfirmed(words))
    return { ok: false, why: 'a figure they never gave' };
  if (gapsIn(words, answering).length > 0) return { ok: false, why: 'a gap left for them' };
  const given = figuresGiven(answering);
  // A sum sent by how big it is may be said so ("a six-figure saving"), and only so.
  const sized = answering.entry.exactFigures ? words : withoutSizes(words, toldIn(answering));
  const said = [...numbersIn(withoutMarkers(withoutPointingBack(sized)))].filter(
    (figure) => figure !== '1',
  );
  if (said.some((figure) => !given.has(figure)))
    return { ok: false, why: 'a figure they never gave' };
  const toned = toneBroken(words, answering);
  if (toned !== undefined) return { ok: false, why: toned };
  return { ok: true, words, broken: brokenBy(words, asked.rules) };
}

/**
 * Words in square brackets, with a letter in them, at no word: "[your role]", where "rota[i]" is
 * code's and no gap.
 */
const BRACKETED = /(?<![\p{L}\p{N}])\[[^\]\n]*\p{L}[^\]\n]*\]/gu;

/**
 * The gaps a draft leaves for them to fill ("[Aquí falta un reto concreto…]"):
 * its words in brackets that they and the question never gave, which never reach a form.
 */
function gapsIn(words: string, answering: Answering): string[] {
  const given = [answering.entry.words, theirsIn(answering), answering.question].join('\n');
  return [...words.matchAll(BRACKETED)].map(([gap]) => gap).filter((gap) => !given.includes(gap));
}

/** The names a tone's draft gives that their answer and the question don't. */
const namesAdded = (draft: string, answering: Answering): string[] =>
  namesBeyond(draft, [answering.entry.words, theirsIn(answering), answering.question].join('\n'));

/**
 * Why a draft in a tone isn't taken, where it isn't (SPEC 2.4: "uses only what the person says"):
 * longer than their own answer, which "brief" never is, or naming what they didn't. A figure they
 * never gave is refused as in every draft.
 */
function toneBroken(words: string, answering: Answering): Refusal | undefined {
  if (answering.tone === undefined) return undefined;
  if (wordsIn(words).length > wordsIn(answering.entry.words).length) return 'longer than theirs';
  return namesAdded(words, answering).length > 0 ? 'a name they never gave' : undefined;
}

/**
 * A draft code took, with its tell-tale sentences rewritten (SPEC 4.14) and the question's rules
 * read again, as a rewrite can change its length. One that still claims more of them than they
 * gave, or still has them at a job they've left, isn't taken: code can't mend either, and an
 * answer never says what isn't so of them (2.4).
 */
async function toldPlainly(checked: Checked, answering: Answering, ask: Ask): Promise<Checked> {
  if (!checked.ok) return checked;
  const words = await withoutTellTales(checked.words, answering, ask);
  if (claiming(words, theirsIn(answering)).length > 0) {
    return { ok: false, why: 'a claim stronger than theirs' };
  }
  if (leftAsNow(words, answering).length > 0) return { ok: false, why: 'a job left, told as now' };
  // Nor one a rewrite copied in.
  if (hasGeneralSums(words) || hasUnconfirmed(words))
    return { ok: false, why: 'a figure they never gave' };
  // Nor a tone's draft a rewrite made longer, or had name something.
  const toned = toneBroken(words, answering);
  if (toned !== undefined) return { ok: false, why: toned };
  return { ok: true, words, broken: brokenBy(words, askedOf(answering).rules) };
}

/** All they gave at a card's steps, as it was given. */
const givenIn = (steps: readonly TappedStep[]): string => steps.map(givenAt).join('\n');

/**
 * What an answer from a card's taps is written from: none of their entry, which only names them.
 * All of it is said as any request says it, with no sum as told and nobody by name. Who's named is
 * looked for in what they typed and never in a tap, whose words are their AI's own: a tool's name
 * is read there as a person's too easily ("Knotwise, a user list").
 */
function tappedFrom(answering: Answering): AnswerFrom {
  const { question, maxLength, hint, tapped, resume, voice, found, shown = {} } = answering;
  const steps = tapped?.steps ?? [];
  const typed = steps.map((step) => step.typed ?? '').join('\n');
  // Nor in the entry, which has the taps' names in it.
  const unnamed = { ...answering, entry: { ...answering.entry, words: '' } };
  const theirs = sayingElse(unnamed, typed);
  return {
    question,
    steps: steps.map(({ prompt, tapped: taps, typed: said }) => ({
      prompt,
      tapped: taps.map(({ name, scene }) => ({
        name: theirs(name),
        ...(scene === undefined ? {} : { scene: theirs(scene) }),
      })),
      ...(said === undefined ? {} : { typed: theirs(said) }),
    })),
    at: tapped?.at ?? 0,
    sums: [givenIn(steps), resume ?? ''].join('\n'),
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(hint === undefined ? {} : { hint }),
    // Somebody they typed of is somebody in their resume too, whatever it says around the name.
    ...(resume === undefined
      ? {}
      : { resume: sayingElse(unnamed, [typed, resume].join('\n'))(resume) }),
    ...(voice === undefined ? {} : { voice: voice.map(theirs) }),
    ...(found === undefined ? {} : { found }),
    ...(shown.job === undefined ? {} : { job: shown.job }),
    ...(shown.beside === undefined ? {} : { beside: shown.beside.map(theirs) }),
  };
}

/**
 * An answer from the person's AI (`ask` runs each request), checked and without its tell-tales;
 * nothing where the request to write it fails, and the card then offers their own words.
 */
export async function writeAnswer(answering: Answering, ask: Ask): Promise<Checked | undefined> {
  if (answering.tapped !== undefined) return answerTapped(tappedFrom(answering), ask);
  if (tellsStory(answering)) return tellStory(answering, ask);
  // Checked and rewritten against what their AI was sent, and no more.
  const sent = sentOf(answering);
  let checked: Checked;
  try {
    const answer = await ask(writeTask(answering));
    if (answer.fits === false) return NOT_AN_ANSWER;
    checked = checkedAnswer(answer, sent);
  } catch {
    return undefined;
  }
  return toldPlainly(checked, sent, ask);
}
