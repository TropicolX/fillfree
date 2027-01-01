import type { Language } from './language';
import { ASKS, readingOf } from './parts';
import { ASKING_IN } from './parts-languages';
import { LETTER } from './wording';

/*
 * Which parts of a question a story answers one at a time (SPEC 4.14: "Code directs, the AI
 * writes"). "Tell us about a time a plan fell through. What did you do, and how did it end?" is
 * three parts, and the first isn't one for a story: telling it is what answers that. It's left out
 * only where it's plainly that, by what's here, and it stays in any other wording: a part too many
 * costs a flat sentence, where one too few leaves what they asked unanswered.
 */

/** What only makes telling them to a question: "Can you tell us about a time …?" */
const POLITELY =
  /^(?:can|could|would|will) you (?:please |briefly )?(?=(?:tell|describe|share|give|talk|walk)\b)/i;

/** What comes between telling them to and the story, in any of them: "us a bit about", "Sie uns kurz von". */
const SMALL =
  'us|me|a|bit|little|more|briefly|in|detail|about|of|with|through|sie|uns|mir|bitte|kurz|von|über|nous|moi|brièvement|détail|de|sobre|brevemente|detalle|detalhe|di|ci|ons|over|kort|oss|os|om|gärna|gjerne|gerne';

/** "Your hardest", "the most difficult", "my worst". */
const MOST = '(?:your|the) (?:most (?!relevant|recent)\\p{L}+|\\p{L}+est|best|worst|last)';

/** One of something, in each language. */
const ONE: Readonly<Record<Language, string>> = {
  en: `an?|one|${MOST}`,
  de: 'eine?[mnr]?',
  fr: "(?:d[’'])?une?",
  es: 'una?',
  nl: 'een',
  pt: 'uma?',
  it: "un[ao]?|un[’']",
  sv: 'en|ett',
  no: 'en|et|ei',
  da: 'en|et',
};

/** What a story can be of, in each language: a time, a problem, a decision. */
const HAPPENED: Readonly<Record<Language, string>> = {
  en: 'time|moment|occasion|situation|example|instance|incident|event|experience|project|problem|challenge|obstacle|setback|mistake|failure|conflict|disagreement|decision|achievement|accomplishment|success|crisis',
  // Nouns run together: "Softwareprojekt", "Konfliktsituation".
  de: '\\p{L}*(?:situation|moment|beispiel|projekt|problem|herausforderung|fehler|misserfolg|konflikt|entscheidung|erfolg|erlebnis|erfahrung|gelegenheit|ereignis|vorfall|panne|krise)',
  fr: 'situation|moment|exemple|occasion|expérience|projet|problème|défi|obstacle|erreur|échec|conflit|désaccord|décision|réussite|succès|incident|fois|crise',
  es: 'situación|momento|ejemplo|ocasión|experiencia|proyecto|problema|reto|desafío|obstáculo|error|fracaso|conflicto|desacuerdo|decisión|logro|éxito|incidente|vez|crisis',
  nl: '\\p{L}*(?:situatie|moment|voorbeeld|gelegenheid|ervaring|project|probleem|uitdaging|fout|mislukking|conflict|beslissing|succes|incident|keer|crisis)',
  pt: 'situação|momento|exemplo|ocasião|experiência|projeto|projecto|problema|desafio|obstáculo|erro|fracasso|conflito|decisão|conquista|sucesso|incidente|vez|crise',
  it: 'situazione|momento|esempio|occasione|esperienza|progetto|problema|sfida|ostacolo|errore|fallimento|conflitto|disaccordo|decisione|successo|episodio|volta|crisi',
  sv: '\\p{L}*(?:situation|tillfälle|exempel|erfarenhet|projekt|problem|utmaning|misstag|misslyckande|konflikt|beslut|framgång|gång|händelse|kris)',
  no: '\\p{L}*(?:situasjon|anledning|eksempel|erfaring|prosjekt|problem|utfordring|feil|konflikt|beslutning|uenighet|suksess|gang|hendelse|krise)',
  da: '\\p{L}*(?:situation|lejlighed|eksempel|erfaring|oplevelse|projekt|problem|udfordring|fejl|konflikt|beslutning|uenighed|succes|gang|hændelse|krise)',
};

/** What somebody did, after "you": "built", "have led", "’ve really changed", but not "a boat you used" or "a boss you had". */
const DID =
  "(?: have| had|[’']ve|[’']d)? (?:personally owned|(?:\\p{L}+ly )?(?:(?!(?:used|liked|loved|admired|enjoyed|wanted|needed|expected|earned|attended|completed|received|respected|trusted|owned|lived)(?!\\p{L}))\\p{L}{2,}ed|had(?= to)|built|led|made|ran|took|gave|held|won|lost|wrote|taught|found|set|put|kept|brought|dealt|drove|fought|fell|got|grew|laid|left|overcame|overcome|saw|sold|spent|stood|thought|told|went|did|done|began|broke|chose|caught|cut|felt|heard))";

/** In "a crossing you led", what may come between: anything but what asks, or what no story is of. */
const BETWEEN =
  "(?:,? (?!(?:you|your|what|why|how|few|couple|number|link|links|list|overview|summary|outline|description|explanation|introduction|strengths?|weakness(?:es)?|skills?|qualit(?:y|ies)|qualifications?|values?|hobby|reasons?)(?!\\p{L}))[\\p{L}\\p{N}’'/-]+){0,16}";

/** Whose it is, in any of them, and what else a second thing to tell starts with: "and the boat". */
const WHOSE =
  'your|ihre?[rnms]?|deine?[rnms]?|eure?[rnms]?|votre|vos|ton|ta|tes|tus?|sus?|tuo|tua|suo|sua|vostr[oa]|je|jouw|uw|seu|teu|din|ditt|dit|dina|dine|deres|jeres';
const THE = "the|der|die|das|den|le|la|les|el|los|las|il|lo|o|a|de|het|l[’']";

/** Whom it's asked of, in any of them: "a time you and your crew …" asks nothing more. */
const THEM = 'you|sie|du|ihr|vous|toi|tú|usted|você|tu|lei|u|jij|je|dere|i';

/** What goes on to ask more: "…, including your role", "… and explaining how". */
const TAKING_IN =
  'including|highlighting|explaining|describing|outlining|detailing|covering|noting|stating|showing|focusing on|along with|as well as|plus|sowie|samt|inklusive|einschließlich|ainsi que|y compris|incluyendo|así como|incluindo|assim como|incluso|compreso|inclusief|evenals|inkludert|herunder';

/** "What", said with no question word: "ce que vous avez fait". */
const WHAT = "ce qu(?:e|i|(?=[’']))|lo que|quello che|ciò che|det (?:du|ni|som|i)";

/** "An example of your work", "ein Beispiel Ihrer Arbeit": it's theirs they're to tell about, and no story. */
const THEIRS = ` (?:(?:of|von|aus|für|de|di|van|av|af|på) (?:${WHOSE})|ihrer|deiner|eurer)(?!\\p{L})`;

/** ... nor is a kind of person or thing: "a project manager". */
const KIND_OF = ' (?:managers?|management|levels?|plans?|tools?)(?!\\p{L})';

/**
 * Said in the past, as what's asked of a story is: "What did you do?", "How was it?". "How would you
 * fix it?" and "What do you do first?" ask about what they're told of, which an answer has to name.
 */
const PAST: Readonly<Record<Language, string>> = {
  en: `did|was|were|had|happened|went|came|got|made|you${DID}`,
  de: 'war|waren|haben|hast|habt|hat|hatten?|sind|bist|wurden?|lief|ging|kam|endete|geschah|passierte',
  fr: "avez|as|a|ont|étai(?:t|ent)|êtes|es|est-il arrivé|s[’']est",
  es: '\\p{L}+(?:aste|iste|asteis|isteis|ó)|fue|fueron|era|has|ha|habéis|hizo|hubo',
  nl: 'heb|hebt|hebben|heeft|was|waren|deed|ging|liep|had|hadden|werd|gebeurde|kwam',
  pt: '\\p{L}+(?:aste|este|iste|ou|eu|iu)|foi|foram|era|fez|teve',
  it: 'hai|ha|hanno|avete|è|era|erano|sei|fu|successe',
  sv: 'gjorde|var|hände|gick|har|hade|blev|slutade|lärde|kom',
  no: 'gjorde|var|skjedde|gikk|har|hadde|ble|endte|lærte|kom',
  da: 'gjorde|var|skete|gik|har|havde|blev|endte|lærte|kom',
};

/** What's asked about the employer, and not of a story: "Where did you hear about us?". */
const ABOUT_US =
  '(?<!(?:tell|with|show|give|walk) )us|our|this (?:role|job|position|post|company|team)|uns|unser\\p{L}*|nous|notre|nos|nosotr[oa]s|nuestr[oa]s?|ons|onze?|nós|noss[oa]s?|noi|nostr[oaie]|oss|vår\\p{L}*|vores?';

/** Words that join a clause to what's told as often as they ask: "en situation, hvor …". */
const WHERE_OR_WHEN = new Set(
  'wo wann où quand dónde cuándo waar wanneer onde quando dove när hvor når hvornår'.split(' '),
);

/** What asks only for a reason, which nobody can give for a story that isn't told. */
const WHY = new RegExp(
  `^[¿\\s]*(?:why|warum|wieso|weshalb|pourquoi|por qu[eé]|porquê|waarom|perché|varför|hvorfor)(?!${LETTER})`,
  'iu',
);

const word = (one: string) => `(?:${one})(?!-?${LETTER})`;

/** A part that asks for a story and nothing of it yet: "Tell us about a time …", "Describe a project …". */
function asksForStory(asked: string, language: Language): boolean {
  const part = asked.replace(POLITELY, '');
  // Its own language first: "describe" tells in Spanish as it does in English.
  const own = ASKING_IN[language];
  const { tells } = readingOf(own);
  const [read, telling, asks, tell, and] =
    own !== undefined && tells?.test(part) === true
      ? ([
          language,
          tells.source,
          own.asks.filter((one) => !WHERE_OR_WHEN.has(one)).join('|'),
          own.tells.join('|'),
          own.and,
        ] as const)
      : ([
          'en',
          ASKS.source,
          'what|why|how|which|who',
          'describe|explain|tell|share|outline|say|give|include|discuss|list|name|its|any',
          'and',
        ] as const);
  const plain = `(?:${ONE[read]})(?: |(?<=[’']))(?:(?!${word(`${SMALL}|for|and`)})[\\p{L}’'-]+,? ){0,5}${word(HAPPENED[read])}(?!${THEIRS}|${KIND_OF})`;
  const didIt = `(?:(?:an?|one|something|${MOST})(?!${LETTER})${BETWEEN}|(?<=about )when) you${DID}(?!${LETTER})`;
  const story = new RegExp(
    `(?:${telling})(?:[ -](?:${SMALL})(?!${LETTER}))* (?:${read === 'en' ? `${plain}|${didIt}` : plain})`,
    'iu',
  ).exec(part);
  if (story === null) return false;
  // Anything of theirs it goes on to ask for: ": what happened", ", your role in it", "and explain".
  const more = `${asks}|${WHOSE}|${tell}|${WHAT}`;
  // After a comma "die" or "la" may only start a clause, so "the" counts there in English alone.
  const listed = read === 'en' ? `${more}|the` : more;
  // "And" may go on to ask for anything. In English what they did goes on with the story.
  const goesOn = read === 'en' ? `(?! you(?!${LETTER})|${DID}(?!${LETTER}))` : '';
  return !new RegExp(
    `(?:[,:;(–—]|\\s-)\\s*${word(listed)}|(?<!(?<!${LETTER})(?:${THEM})) (?:(?:${and}|ed|&)(?!${LETTER})${goesOn}|(?:${TAKING_IN}) ${word(`${more}|${THE}`)})`,
    'iu',
  ).test(part.slice(story.index + story[0].length));
}

/** A part that asks for more of a story: in the past, not about the employer, and not only why. */
const asksOfIt = (part: string, language: Language): boolean =>
  new RegExp(`(?<!${LETTER})(?:${PAST[language]}|${PAST.en})(?!${LETTER})`, 'iu').test(part) &&
  !new RegExp(`(?<!${LETTER})(?:${ABOUT_US})(?!${LETTER})`, 'iu').test(part) &&
  !WHY.test(part);

/**
 * The parts a story answers one at a time: all of them but a first that only asks for the story
 * ("Tell us about a time a plan fell through. What did you do, and how did it end?"), as telling it
 * is what answers that. Where nothing after it asks for more of the story, it's all of them.
 */
export function partsOfStory(parts: readonly string[], language: Language = 'en'): string[] {
  const [first = '', ...rest] = parts;
  return rest.some((part) => asksOfIt(part, language)) && asksForStory(first, language)
    ? rest
    : [...parts];
}
