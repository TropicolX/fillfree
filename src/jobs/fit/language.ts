/*
 * The language something is written in, told by the small words it can't do without, or by its
 * letters: a posting in German asks for German, whether or not it says so, and whoever wrote their
 * profile in it has it.
 */

/** English's commonest small words that the others don't have. */
const ENGLISH = 'the and of to with you your our we this will that be are have from by';
/** The other languages' commonest, by their English names (`LANGUAGES`). */
const OTHERS: Readonly<Record<string, string>> = {
  German: 'und der die das den mit für sie wir ist ein eine zu im bei dich du auf von oder als',
  French: 'et de la le les des une un dans pour vous nous avec sur est à en du au par ou',
  Dutch: 'en de het een van je met voor wij zijn aan bij ons jouw niet ook dat op om te',
  Swedish: 'och att som för är med vi du dig av på till ett den en eller hos i inom dina',
  Norwegian: 'og å som for er med vi du deg av på til et en eller hos i innen dine ikke',
  Danish: 'og at som for er med vi du dig af på til et en eller hos i inden dine ikke',
  Finnish: 'ja on sinulla olet meillä sekä että ovat kanssa tai myös sinun jotka voit joka',
  Spanish: 'y de la el los las una un para con por del que en tu nuestro como más se',
  Portuguese: 'e de o a os as uma um para com por do da que em você não mais nosso como',
  Italian: 'e di la il gli della una un per con che nella nostro sono dei più alla le si',
  Catalan: 'i de la el els les una un per amb que en és als del més nostre com',
  Polish: 'i w z na do oraz się dla jest nie że lub od jak są przez pracy o',
  Czech: 'a v s na se pro je nebo jsme máš ve že co do k i práce jako',
  Slovak: 'a v s na sa pre je alebo sme máš vo že čo do k aj práce ako',
  Croatian: 'i u s na se za je ili smo su da što od te rad kao',
  Hungarian: 'és a az hogy egy nem van vagy meg csak is mint',
  Romanian: 'și si în in de la cu pentru sau este care din un o să sa ai',
  Turkish: 've bir için ile bu olarak veya da de olan en gibi',
  Estonian: 'ja on ning või et sa meie kui ka oma see mis',
  Latvian: 'un ir ar uz par vai no kas tu mēs kā arī',
  Lithuanian: 'ir su į iki bei kad mes tavo mūsų ar yra už',
};
const setOf = (words: string): ReadonlySet<string> => new Set(words.split(' '));
const IN_ENGLISH = setOf(ENGLISH);
const IN_OTHERS = Object.entries(OTHERS).map(([name, words]) => [name, setOf(words)] as const);
/** The fewest small words that tell one language from another. */
const ENOUGH = 8;

/** Those told by their letters, each before one whose letters take in its own. */
const LETTERS: readonly (readonly [string, RegExp])[] = [
  ['Ukrainian', /[іїєґ]/],
  ['Russian', /[ыэ]/],
  ['Bulgarian', /\p{Script=Cyrillic}/u],
  ['Japanese', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ['Chinese', /\p{Script=Han}/u],
  ['Korean', /\p{Script=Hangul}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Hebrew', /\p{Script=Hebrew}/u],
  ['Arabic', /\p{Script=Arabic}/u],
];

/**
 * The language a text is in, by its English name: none where it's English, or as much English. One
 * with a few lines in English about the company is in the language of the rest, and one that says it
 * all twice isn't: so its sentences are counted, as a language's small words are more in some.
 */
export function languageOf(text: string): string | undefined {
  const sentences = text
    .split(/\n|(?<=[.!?])\s/)
    .map((it) => it.toLowerCase().match(/\p{L}+/gu) ?? []);
  const words = sentences.flat();
  const foreign = words.filter((word) => !/\p{Script=Latin}/u.test(word)).join('');
  if (foreign.length * 2 > words.join('').length) {
    return LETTERS.find(([, letter]) => letter.test(foreign))?.[0];
  }
  const countIn = (those: readonly string[], small: ReadonlySet<string>) =>
    those.filter((word) => small.has(word)).length;
  let most = { name: '', small: IN_ENGLISH, count: ENOUGH - 1 };
  for (const [name, small] of IN_OTHERS) {
    const count = countIn(words, small);
    if (count > most.count) most = { name, small, count };
  }
  const moreSo = sentences.map((it) => countIn(it, most.small) - countIn(it, IN_ENGLISH));
  const inIt = moreSo.filter((by) => by > 0).length;
  const inEnglish = moreSo.filter((by) => by < 0).length;
  return inIt > 0 && inIt >= 2 * inEnglish ? most.name : undefined;
}
