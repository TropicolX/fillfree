/**
 * The language an answer is written in (SPEC 4.14: "Answers are in the language of the question
 * or posting, whatever language the story was told in"): the question's, where its words say;
 * else the posting's; else English.
 */
export const LANGUAGES = ['en', 'de', 'fr', 'es', 'nl', 'pt', 'it', 'sv', 'no', 'da'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language's name, as a request to write in it says it. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  nl: 'Dutch',
  pt: 'Portuguese',
  it: 'Italian',
  sv: 'Swedish',
  no: 'Norwegian',
  da: 'Danish',
};

/**
 * Short words each language uses all the time and the others mostly don't: enough to tell which
 * a question, a posting or an answer is in from a sentence, with no model asked. A word two of
 * them both use all the time is on both lists, so it counts for neither over the other: "en" is
 * Spanish's and French's as much as Dutch's and the Nordic languages', "je" French's as much as
 * Dutch's, "at" Norwegian's as much as Danish's, "was" English's and "su" Italian's. An answer is
 * told in the first person, so "ich", "wir" and "my" count, and Norwegian's "seg" and Danish's
 * "sig" tell the two apart.
 */
export const COMMON: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'the',
    'and',
    'you',
    'your',
    'what',
    'why',
    'how',
    'with',
    'about',
    'this',
    'are',
    'for',
    'was',
    'my',
    'that',
    'they',
    'were',
  ],
  de: [
    'und',
    'sie',
    'ihre',
    'warum',
    'wie',
    'was',
    'mit',
    'bei',
    'uns',
    'diese',
    'eine',
    'nicht',
    'ich',
    'wir',
  ],
  fr: [
    'et',
    'vous',
    'votre',
    'pourquoi',
    'comment',
    'avec',
    'nous',
    'les',
    'des',
    'une',
    'pour',
    'est',
    'en',
    'je',
  ],
  es: [
    'y',
    'usted',
    'por',
    'qué',
    'cómo',
    'con',
    'los',
    'las',
    'una',
    'para',
    'nuestro',
    'su',
    'en',
  ],
  nl: ['en', 'je', 'jouw', 'waarom', 'hoe', 'wat', 'met', 'ons', 'een', 'het', 'voor', 'bij'],
  pt: ['e', 'você', 'seu', 'sua', 'por', 'como', 'com', 'nós', 'uma', 'para', 'os', 'não'],
  it: ['e', 'perché', 'come', 'con', 'noi', 'una', 'il', 'gli', 'per', 'della', 'tuo', 'tua', 'su'],
  sv: ['och', 'du', 'din', 'varför', 'hur', 'vad', 'med', 'oss', 'en', 'ett', 'för', 'att'],
  no: [
    'og',
    'du',
    'din',
    'hvorfor',
    'hvordan',
    'hva',
    'med',
    'oss',
    'en',
    'et',
    'for',
    'å',
    'at',
    'seg',
  ],
  da: [
    'og',
    'du',
    'din',
    'hvorfor',
    'hvordan',
    'hvad',
    'med',
    'os',
    'en',
    'et',
    'for',
    'at',
    'sig',
  ],
};

/**
 * The language some words are in, by which language's common words they hold most of, or
 * nothing where too few are counted to say (fewer than two), or two languages tie. One word said
 * twice is no other language than English: "come" is Italian's, and "met" Dutch's.
 */
export function languageOf(text: string): Language | undefined {
  // Split at every apostrophe, straight or curly: "what's" counts its "what", as "what’s" does,
  // and "d'une" its "une".
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const scores = LANGUAGES.map(
    (language) =>
      [language, words.filter((word) => COMMON[language].includes(word)).length] as const,
  ).sort((one, other) => other[1] - one[1]);
  const [best, next] = scores;
  if (best === undefined || best[1] < 2 || next?.[1] === best[1]) {
    return undefined;
  }
  const said = new Set(words.filter((word) => COMMON[best[0]].includes(word)));
  if (best[0] !== 'en' && said.size < 2) return undefined;
  return best[0];
}

/** The language to answer a question in: its own, else its posting's, else English. */
export const answerLanguage = (question: string, posting = ''): Language =>
  languageOf(question) ?? languageOf(posting) ?? 'en';

/**
 * In the languages whose words about the one speaking often show their gender, a pair that would,
 * for the request to show what to word around: fillfree doesn't know their gender, and their
 * self-ID answer is never written into an answer.
 */
const GENDERED: Readonly<Partial<Record<Language, string>>> = {
  es: '"encantado" or "encantada"',
  fr: '"ravi" or "ravie"',
  it: '"contento" or "contenta"',
  pt: '"animado" or "animada"',
  de: '"Entwickler" or "Entwicklerin"',
};

/** What a request to write an answer says of its language, and of a gender it would show. */
export function writeIn(language: Language): string {
  const said = `Write the answer in ${LANGUAGE_NAMES[language]}, whatever language their own words are in.`;
  const gendered = GENDERED[language];
  return gendered === undefined
    ? said
    : `${said} Say nothing of their gender that their own words don’t: where a word about them would show it, as ${gendered} would, word it so it doesn’t.`;
}
