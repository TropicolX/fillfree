import { numbersIn } from '../questions/facts';
import { hasGeneralSums, withoutPointingBack, withoutSizes } from './figures';
import { partsLeftOut } from '../questions/parts';
import { brokenBy, isBulleted, wordsIn, type Broken } from '../questions/rules';
import {
  askedOf,
  sentOf,
  writeTask,
  writeTwoTask,
  type Answering,
  type ModelAnswer,
  type Versions,
} from './write';
import { claiming } from './claims';
import { namesIn } from './people';
import { leftAsNow } from './still-there';
import { theirsIn, withoutTellTales, type Ask } from './rewrite';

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
  | 'a gap left for them';

/** What a draft is where their AI says its story doesn't answer the question. */
const NOT_AN_ANSWER: Checked = { ok: false, why: 'not an answer to it' };

export type Checked =
  /** Its words, and the question's rules it breaks, for the card to say. */
  { ok: true; words: string; broken: Broken[] } | { ok: false; why: Refusal };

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

/** A name in a greeting: a title, a word with a capital (never "I"), or a number ("Berth 7"). */
const NAMED = String.raw`(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof)\.|(?!I\b|I['’])[A-Z][\w'’&-]*|\d+)`;
/** A word in a greeting that says who it's to. */
const WHO = String.raw`(?:[Tt]eam|[Ee]veryone|[Aa]ll|[Tt]here|[Ff]olks|[Mm]anagers?|[Cc]ommittee|[Rr]ecruiters?)`;
/** The other words a greeting may have: "Dear Harbourline hiring team", "Dear Sir or Madam". */
const BESIDE = String.raw`(?:the|our|hiring|recruiting|or|and)`;

/**
 * A letter's greeting at the start of a passage: its word, then only names, words that say who
 * and the words beside them, up to the mark that closes it or its line's end ("Dear team,", "To
 * whom it may concern:", "Hi there.", "Dear Mr. Pennant,"). At any other word it isn't one, so
 * "Hi everyone I ran the handover." is left as it is: a greeting left in the box
 * is seen, and the answer's first words taken off wouldn't be.
 */
const GREETING = new RegExp(
  String.raw`^(?:[Dd]ear|[Tt]o whom it may concern|[Hh]ello|[Gg]reetings|[Hh]i)(?![\w-])(?:\s+(?:${NAMED}|${WHO}|${BESIDE}))*\s*(?:[,!:.?]|(?=\n)|$)`,
  'u',
);

/** A greeting that's only its word, which may have whom it's to after its comma: "Hello,". */
const BARE = /^(?:hello|hi|greetings)\s*,$/i;

/**
 * Whom a bare greeting is to ("Hello, hiring team!", "Hi, Berth 7 Ferries team,"): a word that
 * says who, after names or "hiring" at most, and closed by a colon or an exclamation mark, or by
 * a comma where a new sentence or line follows. Nothing else is taken, so the start of an answer
 * never is: "Hello, In March, I ran…", "Hello, I lead a team, and…" and "Hello, our team, which I
 * led, …" keep theirs. A name after the comma ("Hello, Sam!")
 * is left, for the person to see and take off.
 */
const ADDRESSEE = new RegExp(
  String.raw`^(?:(?:${NAMED}|${BESIDE})\s+){0,4}${WHO}\s*(?:[!:](?=\s|$)|,(?=\s*(?:\n|\p{Lu}|$)))`,
  'u',
);

/**
 * How a letter starts, or a reply that isn't the answer yet (SPEC 4.14: never "I am writing to…"):
 * a sentence of its own, which goes whole.
 */
const OPENINGS: readonly RegExp[] = [
  /^i(?:'m|’m| am) (?:writing|reaching out|excited|thrilled|delighted|pleased|eager|honou?red)\b/i,
  /^i (?:would|'d|’d) (?:like|love) to (?:express|apply|take this opportunity)\b/i,
  /^thank you\b/i,
  /^(?:what an? |that's an? |that’s an? |this is an? )?(?:great|good|excellent|interesting|wonderful) question\b/i,
];

/**
 * The question's premise said back before the answer, up to its "because": "I think I'd be a good
 * fit for this role because I like clear data." is "I like clear data." (SPEC 4.14: the first
 * sentence starts with the answer, not the question's words said back.) Only in the languages
 * where what follows "because" reads as a sentence of its own: in German and Dutch it puts its
 * verb last, and in Swedish, Norwegian and Danish its adverbs move, so there it stays.
 */
const FIT_SAID_BACK: readonly RegExp[] = [
  /^(?:i (?:think|believe|feel) (?:that )?)?i(?:['’]d be| would be|['’]m| am) (?:a )?(?:really )?(?:good|great|strong|perfect|natural|right) (?:fit|match|choice|option)(?: for (?:this|the) (?:role|position|job|team))?,? because\s+(?!of\b)/iu,
  /^(?:i (?:think|believe|feel) (?:that )?)?i(?:['’]d| would)? fit(?: in)?(?: really| very)? well(?: here| in this role)?,? because\s+(?!of\b)/iu,
  /^(?:(?:creo|pienso|considero) que )?(?:(?:encajo|encajaría)(?: muy)? bien|(?:soy|sería) (?:una buena opción|una gran opción|un buen candidato|una buena candidata|la persona adecuada))(?: (?:en|para) (?:este|el) (?:puesto|rol|trabajo|cargo|equipo))?,? porque\s+/iu,
  /^(?:je (?:pense|crois) (?:que )?)?(?:je (?:suis|serais) |être )(?:un bon candidat|une bonne candidate|un bon choix|le bon profil|la bonne personne)(?: pour (?:ce|le) (?:poste|rôle))?,? (?:car\s+|parce que\s+|parce qu['’]\s*)/iu,
  /^(?:(?:acho|acredito|penso) que )?(?:me encaixo bem|(?:sou|seria) (?:uma boa opção|uma ótima opção|um bom candidato|uma boa candidata|a pessoa certa))(?: (?:nesta|neste|para esta|para este|para a|para o) (?:vaga|função|posição|cargo))?,? porque\s+/iu,
  /^(?:(?:penso|credo|ritengo) (?:che |di )?)?(?:sarei|sono|essere) (?:la persona giusta|un buon candidato|una buona candidata|una buona scelta|adatt[oa])(?: (?:per|a) (?:questo|questa|il|la) (?:ruolo|posizione|lavoro))?,? perché\s+/iu,
];

/**
 * A stock lead-in to the answer's first sentence ("Of course,", "As an experienced deck officer,",
 * "With 10 years at sea,", or the question's premise said back): only it goes, as the answer is
 * the rest of the sentence.
 */
const LEAD_INS: readonly RegExp[] = [
  /^(?:certainly|absolutely|of course|sure)[,!.]\s*/i,
  /^as an? (?:experienced|seasoned|passionate|dedicated|highly|motivated|results)\b[^,.!?\n]*,\s*/i,
  /^with (?:over |more than |nearly |almost )?\d+\+? years\b[^,.!?\n]*,\s*/i,
  ...FIT_SAID_BACK,
];

/** How a letter ends: a sign-off on a line of its own, its name after it, or thanks for reading. */
const SIGN_OFF =
  /^(?:(?:(?:best|kind|warm|warmest)\s+)?(?:regards|wishes)|sincerely|yours (?:sincerely|faithfully|truly)|many thanks|thanks|thank you|cheers|best)[,!.]?$/i;
const THANKS = /^thank you for (?:your time|considering|reading|the opportunity)\b/i;

/** The first sentence or line of some text, and what comes after it. */
function firstPiece(text: string): { piece: string; rest: string } {
  const end = /[.!?](?=\s|$)|\n/.exec(text);
  const cut = end === null ? text.length : end.index + (end[0] === '\n' ? 0 : 1);
  return { piece: text.slice(0, cut).trim(), rest: text.slice(cut).trimStart() };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A passage without its greeting, and whom it's to: "Dear team, I ran the handover." keeps the rest. */
function withoutGreeting(passage: string): string {
  const greeting = GREETING.exec(passage)?.[0];
  if (greeting === undefined) return passage;
  const after = passage.slice(greeting.length).trimStart();
  const to = BARE.test(greeting) ? (ADDRESSEE.exec(after)?.[0] ?? '') : '';
  return capital(after.slice(to.length).trimStart());
}

/**
 * A passage without a letter's start: its greeting, every stock opening before the answer, and a
 * stock lead-in to its first sentence.
 */
function withoutOpening(passage: string): string {
  let rest = withoutGreeting(passage);
  for (;;) {
    const lead = LEAD_INS.map((leadIn) => leadIn.exec(rest)?.[0]).find(
      (found) => found !== undefined,
    );
    if (lead !== undefined) {
      rest = capital(rest.slice(lead.length));
      continue;
    }
    const { piece, rest: after } = firstPiece(rest);
    if (piece === '' || !OPENINGS.some((opening) => opening.test(piece))) return rest;
    rest = after;
  }
}

/** Whether a passage opens as a letter or a stock reply does, which code takes off (`withoutOpening`). */
export const opensStock = (passage: string): boolean => withoutOpening(passage) !== passage;

/** A passage without a letter's end: its sign-off and what follows it, or thanks for reading. */
function withoutEnding(passage: string): string {
  const lines = passage.split('\n');
  const signed = lines.findIndex((line, at) => at > 0 && SIGN_OFF.test(line.trim()));
  const ending = (signed === -1 ? lines : lines.slice(0, signed)).join('\n').trim();
  const thanks = ending.split(/(?<=[.!?])\s+/).at(-1) ?? '';
  return THANKS.test(thanks) && thanks !== ending
    ? ending.slice(0, ending.length - thanks.length).trim()
    : ending;
}

/** The first passage without a letter's start, and the last without its end. */
function withoutLetter(passages: readonly string[]): string[] {
  const last = passages.length - 1;
  return passages.map((passage, at) => {
    const opened = at === 0 ? withoutOpening(passage) : passage;
    return (at === last ? withoutEnding(opened) : opened).trim();
  });
}

/** List markers aren't figures: "2." starting a point says nothing of the story. */
const withoutMarkers = (text: string) => text.replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '');

/**
 * The figures an answer may say: those in the facts they confirmed where the entry has facts
 * (only confirmed chips reach an answer, SPEC 4.14), else in their own words; and in what they
 * tapped, where and when it happened, the question itself, and the company's hooks they ticked,
 * each in the company's own words, checked against the page it came from.
 */
function figuresGiven(answering: Answering): Set<string> {
  const { question, entry, ticked = [] } = answering;
  const when = [entry.when?.start ?? '', entry.when?.end ?? ''].join(' ');
  return numbersIn(
    [
      toldIn(answering),
      entry.taps.join('\n'),
      entry.where?.name ?? '',
      when,
      question,
      ...ticked,
    ].join('\n'),
  );
}

/** What they told, as figures are held to it: the facts they confirmed, else their words. */
function toldOf({ facts, words }: Answering['entry']): string {
  const confirmed = facts.filter((fact) => fact.confirmed).map(({ text }) => text);
  return facts.length > 0 ? confirmed.join('\n') : words;
}

/** What they told, and what they said for each part of the question. */
const toldIn = ({ entry, theirParts = [] }: Answering): string =>
  [toldOf(entry), ...theirParts.map(({ words }) => words)].join('\n');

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
  if (hasGeneralSums(words)) return { ok: false, why: 'a figure they never gave' };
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

/** A name as its own word or words in a text, wherever it is: "Lagos", not "Lagosian". */
const mentions = (name: string, flags = 'gu') =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`,
    flags,
  );

/** Whether a mention at `at` starts a sentence: nothing before it but a sentence's end. */
const startsSentence = (text: string, at: number) =>
  /(?:^|[.!?]["”’)]?\s+)$/u.test(text.slice(0, at));

/**
 * The names a tone's draft gives that their answer and the question don't (`namesIn`): a place, an
 * employer or a person added. A word alone with a capital only where a sentence starts is no name
 * to it, as "Afterwards" starts one and names nothing.
 */
function namesAdded(draft: string, answering: Answering): string[] {
  const given = [answering.entry.words, theirsIn(answering), answering.question].join('\n');
  return namesIn(draft).filter(
    (name) =>
      !mentions(name, 'iu').test(given) &&
      (name.includes(' ') ||
        [...draft.matchAll(mentions(name))].some(({ index }) => !startsSentence(draft, index))),
  );
}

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
  if (hasGeneralSums(words)) return { ok: false, why: 'a figure they never gave' };
  // Nor a tone's draft a rewrite made longer, or had name something.
  const toned = toneBroken(words, answering);
  if (toned !== undefined) return { ok: false, why: toned };
  return { ok: true, words, broken: brokenBy(words, askedOf(answering).rules) };
}

/**
 * An answer from the person's AI (`ask` runs each request), checked and without its tell-tales;
 * nothing where the request to write it fails, and the card then offers their own words.
 */
export async function writeAnswer(answering: Answering, ask: Ask): Promise<Checked | undefined> {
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

/**
 * Two versions from the person's AI (DESIGN 6, "Two versions, the first three times"), in the
 * order asked for, each checked as a draft is and without its tell-tales; nothing where the
 * request to write them fails.
 */
export async function writeTwo(
  answering: Answering,
  versions: Versions,
  ask: Ask,
): Promise<readonly [Checked, Checked] | undefined> {
  const sent = sentOf(answering);
  let both: readonly [Checked, Checked];
  try {
    const { first, second, fits } = await ask(writeTwoTask(answering, versions));
    if (fits === false) return [NOT_AN_ANSWER, NOT_AN_ANSWER];
    both = [checkedAnswer(first, sent), checkedAnswer(second, sent)];
  } catch {
    return undefined;
  }
  return Promise.all([toldPlainly(both[0], sent, ask), toldPlainly(both[1], sent, ask)]);
}
