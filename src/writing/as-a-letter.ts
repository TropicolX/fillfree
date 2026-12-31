/*
 * A letter's start and end, taken off an answer (SPEC 4.14: "shaped as an answer and not a letter"):
 * its greeting, a stock opening or lead-in, its sign-off and its thanks for reading.
 */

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
export function withoutLetter(passages: readonly string[]): string[] {
  const last = passages.length - 1;
  return passages.map((passage, at) => {
    const opened = at === 0 ? withoutOpening(passage) : passage;
    return (at === last ? withoutEnding(opened) : opened).trim();
  });
}
