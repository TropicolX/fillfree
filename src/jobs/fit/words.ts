import { ALPHA_3 } from '../../engine/country-codes';

/*
 * The words a posting's key terms are cut at: English's small words, and the words most postings
 * use whatever the job ("experience", "strong", "team"). What's left between them is what this
 * posting asks for: "public policy", "SQL", "route planning".
 */

export const wordSet = (words: string): ReadonlySet<string> =>
  new Set(words.split(/\s+/).filter(Boolean));

/** Words that join others rather than name anything. */
const SMALL = `a about above across after again against all also although am among an and any are
  as at be because been before being below between both but by can could did do does doing done
  down during each either etc even ever every few for from further had has have having he her
  here hers him his how however i if in into is it its itself just less like may me might more
  most much must my near need needs neither no nor not now of off often on once one only onto or
  other others our ours out over own per plus rather same shall she should since so some such
  than that the their theirs them then there these they this those though through thus to too
  toward towards under until up upon us very via was we were what whatever when where whether
  which while who whom whose why will with within without would yet you your yours yourself
  well e.g i.e eg ie`;

/**
 * Words a posting uses for any job: never in a key term, so "strong executive communication"
 * leaves "executive communication".
 */
const EVERY_POSTING = `abilities ability able acumen added advanced amazing anyone anything
  applicant applicants approach appropriate area areas aspects attention bachelor bachelors based
  basic best better billion billions bonus candidate candidates capable career challenge
  challenges clear closely comfortable committed company complex consistent consistently couple
  critical cross-functional day days decision decisions degree degrees demonstrated desire detail
  details different doctorate dozen dozens dynamic effective effectively enough environment
  equivalent everyone everything example examples excellent exceptional excited exciting expected
  experience experienced experiences expert expertise extensive familiar familiarity fast
  fast-paced fit focus focused form forms full goal goals good great half hands-on happy highly
  hour hours hundred hundreds idea ideal ideally ideas impact impactful important including
  individual initiative initiatives innovative interest job judgement judgment knowledge larger
  least level levels long looking love many master masters meaningful means million millions
  mindset minimum mission month months multiple net new nice number numerous objective objectives
  old opportunities opportunity outcome outcomes ownership part passion passionate person phd
  place plus position potential practical practice practices preferred previous prior priorities
  priority proficiency proficient proven record related relevant required requirements
  responsibilities responsible results role roles self-starter senior sense several similar skill
  skilled skills solid someone something sometimes strong successful supporting team teams term
  thing things thousand thousands thrive time title track type understanding various ways week
  weeks willing willingness world year years`;

/**
 * Words that say little alone but much in a phrase: "customer success", "deep learning",
 * "quality assurance", "distributed systems". They don't cut a phrase, and aren't a term alone.
 */
const ALONE = `base business businesses change changes client clients command continuous core
  creative customer customers data deal deals deep development engineer engineering engineers
  executive executives external field function functions growth high internal issue issues key
  language languages large lead management manager managers operations organisation organization
  organizations partner partners people performance plan plans platform problem problems process
  processes product production products program programs project projects quality real
  relationships services software solution solutions stakeholder stakeholders success support
  system systems talent technical technology tools user users value values`;

const ALONE_WORDS = wordSet(ALONE);

/**
 * Words for how well a language is spoken or written: what a posting asks there is the language,
 * read on its own, so "Fluent Norwegian" asks for Norwegian and not for the word "fluent". Never a
 * term alone, but kept in a phrase, as "React Native" and "conversational design" are terms.
 */
const SPOKEN_WORDS = wordSet(`a1 a2 b1 b2 bilingual business-level c1 c2 conversational fluency
  fluent intermediate mother-tongue multilingual native professional speak speaker speakers
  speaking spoken trilingual verbal written`);
/** What such a word is joined to with a hyphen, or a slash: "near-native", "C1-level". */
const SPOKEN_WITH = wordSet('business level like lower near pre upper');

/** Whether a word is one of those: alone, a level's "+" aside ("B1+"), or joined ("B2/C1"). */
const isSpokenWord = (word: string): boolean => {
  const said = word.replace(/[‐‑]/gu, '-').replace(/\+$/u, '');
  const parts = said.split(/[-/]/u);
  return (
    SPOKEN_WORDS.has(said) ||
    (parts.some((part) => SPOKEN_WORDS.has(part)) &&
      parts.every((part) => SPOKEN_WORDS.has(part) || SPOKEN_WITH.has(part)))
  );
};

/**
 * Numbers written as words, which count rather than name: never a term alone, as "Five years"
 * asks for years, but kept in a phrase, as "Six Sigma" and "First aid" are terms.
 */
const NUMBER_WORDS = wordSet(`zero one two three four five six seven eight nine ten eleven twelve
  thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty
  seventy eighty ninety first second third fourth fifth sixth seventh eighth ninth tenth`);

/** Whether a word is a number written out: "five", "two+", "twenty-five". */
const isNumberWord = (word: string): boolean =>
  word
    .replace(/\+$/u, '')
    .split(/[-‐‑]/u)
    .every((part) => NUMBER_WORDS.has(part));

/** The units a span of time is counted in. */
const TIME_UNIT = /^(minute|hour|day|week|month|year)s?$/u;

/**
 * Whether a word is a span of time, a number joined to its unit ("five-year", "5-year",
 * "24-hour"): it cuts a phrase as "years" does. A number joined to anything else is kept whole
 * ("two-factor").
 */
export const isTimeSpan = (word: string): boolean => {
  const parts = word.split(/[-‐‑]/u);
  const unit = parts.pop() ?? '';
  return (
    parts.length > 0 &&
    TIME_UNIT.test(unit) &&
    parts.every((part) => /^\d+$/u.test(part) || NUMBER_WORDS.has(part))
  );
};

/**
 * Whether a phrase says too little to be a term: a word that does alone ("business", "five"), or
 * nothing in it but how well a language is spoken ("fluent", "native speaker", "business fluent").
 */
export function saysLittle(words: readonly string[]): boolean {
  const [word = '', ...more] = words;
  if (more.length === 0 && (ALONE_WORDS.has(word) || isNumberWord(word))) return true;
  return (
    words.join(' ') === 'mother tongue' ||
    words.every((said) => said === 'business' || isSpokenWord(said))
  );
}

/**
 * Words for who someone is rather than what they can do: a posting's "proactive" or "tenacious"
 * isn't a word to look for in a profile.
 */
const TRAITS = `accountable adaptable ambitious analytical autonomous collaborative curious
  customer-obsessed detail-oriented driven empathetic energetic entrepreneurial enthusiastic
  flexible helpful humble independent motivated organised organized positive proactive reliable
  resourceful results-driven self-motivated tenacious thoughtful`;

/**
 * Verbs a posting says what someone will do with, cut in every form ("conduct", "conducts",
 * "conducting", "conducted"), so "conduct thorough analysis" leaves "thorough analysis". Never a
 * verb whose "-ing" names a skill: "write", "plan", "test", "market", "sell", "design".
 */
const VERBS = `achieve act adapt address adjust advance advise advocate align amplify analyse
  analyze apply ask assess assist attend automate balance become begin believe benefit bring build
  care champion check close coach collaborate collect combine come communicate compile complete
  conduct connect consider continue contribute craft create cultivate debug decide define delight
  deliver demonstrate deploy determine develop diagnose discover discuss draft drive earn educate
  elevate embrace empower enable encourage engage enhance ensure establish evaluate evolve exceed
  execute expand expect explain explore facilitate find fix flag follow foster frame gain gather
  generate get give go grow guide handle help hire identify implement improve influence inform
  innovate inspire integrate interpret investigate join keep know launch learn leverage listen look
  maintain make manage map marshal maximize measure meet mentor migrate minimize monitor motivate
  move navigate obsess operate optimize organize oversee own participate perform pitch play prepare
  present prioritize produce promote propose provide pull push put raise reach receive recommend
  recruit reduce refine reflect relocate represent resolve respond review run say scale secure see
  seek serve set shape share ship show simplify size solve source span spot stay streamline
  strengthen succeed take talk teach think track train translate turn understand unlock use
  validate want win work`;

/** A verb's forms: "-s" or "-es", "-ing" (an "e" dropped), "-ed" or "-d", "y" to "ies" and "ied". */
function formsOf(verb: string): string[] {
  const stem = verb.endsWith('e') && !verb.endsWith('ee') ? verb.slice(0, -1) : verb;
  const forms = [verb, `${stem}ing`, verb.endsWith('e') ? `${verb}d` : `${verb}ed`];
  if (/[^aeiou]y$/.test(verb)) forms.push(`${verb.slice(0, -1)}ies`, `${verb.slice(0, -1)}ied`);
  else forms.push(/(s|sh|ch|x|o)$/.test(verb) ? `${verb}es` : `${verb}s`);
  return forms;
}

/** Words ending in "ly" that aren't the adverbs a posting is full of ("quickly", "closely"). */
const NOT_ADVERBS = new Set(['supply', 'assembly', 'family', 'anomaly', 'italy', 'monopoly']);

/** Whether a word is an adverb made with "ly": "comfortably", "fully", "incredibly". */
export const isAdverb = (word: string): boolean =>
  word.length >= 5 && word.endsWith('ly') && !NOT_ADVERBS.has(word);

/** Words that join others: never in a title's main words. */
export const SMALL_WORDS = wordSet(SMALL);

/** The words a key term is cut at. */
export const CUT_AT: ReadonlySet<string> = new Set([
  ...wordSet(SMALL),
  ...wordSet(EVERY_POSTING),
  ...wordSet(TRAITS),
  ...[...wordSet(VERBS)].flatMap(formsOf),
]);

/** Languages a posting may ask for by name, as English names them. */
export const LANGUAGES: readonly string[] = `Afrikaans Arabic Bengali Bulgarian Cantonese Catalan
  Chinese Croatian Czech Danish Dutch English Estonian Farsi Filipino Finnish French German Greek
  Gujarati Hebrew Hindi Hungarian Icelandic Indonesian Italian Japanese Korean Latvian Lithuanian
  Malay Mandarin Marathi Norwegian Persian Polish Portuguese Punjabi Romanian Russian Serbian
  Slovak Slovenian Spanish Swahili Swedish Tagalog Tamil Telugu Thai Turkish Ukrainian Urdu
  Vietnamese`
  .split(/\s+/)
  .filter(Boolean);

/** Two names of one language, the one a resume or a posting may give first. */
const SAME_LANGUAGE = new Map([
  ['mandarin', 'Chinese'],
  ['farsi', 'Persian'],
  ['tagalog', 'Filipino'],
]);
/** A language by one name, whichever of its names it's given. */
export const languageNamed = (name: string): string =>
  SAME_LANGUAGE.get(name.trim().toLowerCase()) ?? name;
/** The languages a resume's name for one says: "Brazilian Portuguese", "Chinese (Simplified)". */
export const languagesNamed = (said: string): string[] =>
  LANGUAGES.filter((name) => new RegExp(`\\b${name}\\b`, 'i').test(said));

/** Words for where a job is that no country's name covers. */
const REGIONS = `africa americas apac asia emea europe european latam remote hybrid onsite on-site
  office offices hub hubs worldwide global globally anywhere uk usa us eu`;

/** The months and days, which a posting's dates and hours are written in. */
const CALENDAR = `january february march april may june july august september october november
  december monday tuesday wednesday thursday friday saturday sunday`;

let places: ReadonlySet<string> | undefined;

/**
 * Words of places, which say where a job is, not what it asks: every country's name in English, its
 * words one by one ("united", "states"), the regions postings name, and the months and days.
 */
export function placeWords(fold: (text: string) => readonly string[]): ReadonlySet<string> {
  if (places !== undefined) return places;
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const countries = Object.values(ALPHA_3).flatMap((code) => fold(names.of(code) ?? ''));
  places = new Set([...countries, ...wordSet(REGIONS), ...wordSet(CALENDAR)]);
  return places;
}
