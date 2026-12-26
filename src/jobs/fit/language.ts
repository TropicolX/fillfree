/*
 * The language something is written in, told by the small words it can't do without, or by its
 * letters: a posting in German asks for German, whether or not it says so, and whoever wrote their
 * profile in it has it.
 */

/** English's commonest small words that the others don't have. */
const ENGLISH = 'the and of to with you your our we this will that be are have from by';
/** The other languages' commonest, by their English names (`LANGUAGES`). In a tie, the first's. */
const OTHERS: Readonly<Record<string, string>> = {
  German: 'und der die das den mit für sie wir ist ein eine zu im bei dich du auf von oder als',
  French: 'et de la le les des une un dans pour vous nous avec sur est à en du au par ou',
  Dutch: 'en de het een van je met voor wij zijn aan bij ons jouw niet ook dat op om te',
  Afrikaans: 'en die van met vir ons jou jy is het nie ook dat op om te wat aan sal',
  Swedish: 'och att som för är med vi du dig av på till ett den en eller hos i inom dina',
  Norwegian: 'og å som for er med vi du deg av på til et en eller hos i innen dine ikke',
  Danish: 'og at som for er med vi du dig af på til et en eller hos i inden dine ikke',
  Icelandic: 'og að í á er við til sem með um þú af fyrir ekki eru en þér okkur',
  Finnish: 'ja on sinulla olet meillä sekä että ovat kanssa tai myös sinun jotka voit joka',
  Spanish: 'y de la el los las una un para con por del que en tu nuestro como más se',
  Portuguese: 'e de o a os as uma um para com por do da que em você não mais nosso como',
  Italian: 'e di la il gli della una un per con che nella nostro sono dei più alla le si',
  Catalan: 'i de la el els les una un per amb que en és als del més nostre com',
  Polish: 'i w z na do oraz się dla jest nie że lub od jak są przez pracy o',
  Czech: 'a v s na se pro je nebo jsme máš ve že co do k i práce jako',
  Slovak: 'a v s na sa pre je alebo sme máš vo že čo do k aj práce ako',
  Croatian: 'i u s na se za je ili smo su da što od te rad kao',
  Serbian: 'i u na se za je ili smo su da šta od sa rad kao gde ko posla iz',
  Slovenian: 'in v na z s se za je ali smo so da ki kot ter pri iz po bo',
  Hungarian: 'és a az hogy egy nem van vagy meg csak is mint',
  Romanian: 'și si în in de la cu pentru sau este care din un o să sa ai',
  Turkish: 've bir için ile bu olarak veya da de olan en gibi',
  Estonian: 'ja on ning või et sa meie kui ka oma see mis',
  Latvian: 'un ir ar uz par vai no kas tu mēs kā arī',
  Lithuanian: 'ir su į iki bei kad mes tavo mūsų ar yra už',
  Indonesian: 'dan di yang untuk dengan dari kami anda pada ke dalam atau akan ini',
  Malay: 'dan di yang untuk dengan dari kami anda pada ke dalam atau akan ialah boleh mahu',
  Vietnamese: 'và các của cho với trong có là được bạn chúng tôi những về một',
};
/** What a language would have in some words: its small words, or its letters. */
type FoundIn = (words: readonly string[]) => readonly string[];
const smallWords = (small: string): FoundIn => {
  const those = new Set(small.split(' '));
  return (words) => words.filter((word) => those.has(word));
};
const ENGLISH_IN = smallWords(ENGLISH);
/**
 * Those that English has too, or a place's name in it. They count, but not among the different ones:
 * a list in English can hold "a", "do", "I" and "Denver, CO", all four of them in Czech.
 */
const IN_ENGLISH_TOO = smallWords(
  'a ai as at care co den die do for i in is met mint no on per pro see so till van',
);
/** How many different ones there are. */
const differentIn = (found: readonly string[]) =>
  new Set(found).size - new Set(IN_ENGLISH_TOO(found)).size;
const FOREIGN = /[^\P{L}\p{Script=Latin}]/gu;
const LETTERS_IN: FoundIn = (words) => words.join('').match(FOREIGN) ?? [];
const ANY_IN: readonly (readonly [string | undefined, FoundIn])[] = [
  ...Object.entries(OTHERS).map(([name, small]) => [name, smallWords(small)] as const),
  [undefined, LETTERS_IN],
];
/** The fewest of them that tell one language from another, and how many of those must differ. */
const ENOUGH = 8;
const DIFFERENT = 4;

/**
 * Those told by letters of their own, each before one whose letters take in its own. The two with
 * no name are Belarusian, Kazakh and Mongolian, and Macedonian: `LANGUAGES` hasn't those, and they
 * share letters with ones it has.
 */
const LETTERS: readonly (readonly [string | undefined, RegExp, number?])[] = [
  [undefined, /[ўәғқңөұүһ]/g],
  ['Ukrainian', /[іїєґ]/g],
  ['Russian', /[ыэ]/g],
  [undefined, /[ѓќѕ]/g],
  ['Serbian', /[ђћљњ]/g],
  ['Bulgarian', /ъ/g],
  ['Korean', /\p{Script=Hangul}/gu, 2],
  // Characters Japanese writes another way: a posting in Chinese can name a company from there.
  ['Chinese', /[这這们們您你经經职验驗设發发开务员责业对對團团队]/g],
  ['Japanese', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['Chinese', /\p{Script=Han}/gu],
  ['Greek', /\p{Script=Greek}/gu],
  ['Hebrew', /\p{Script=Hebrew}/gu],
  ['Urdu', /[ٹڈڑںے]/g],
  ['Persian', /[پچژگ]/g],
  ['Arabic', /\p{Script=Arabic}/gu],
  ['Thai', /\p{Script=Thai}/gu],
];
/**
 * A word whole, whatever marks are in it: cut at them, "U.S.", "we've", "K-5" and "401(k)" would each
 * leave behind what's a word in Czech.
 */
const WORD = /[\p{L}\p{N}](?:\S*[\p{L}\p{N}])?/gu;
/**
 * Whose letters they are: one in a hundred are its own, as a name from elsewhere isn't, or half of
 * Korean, which is nearly all in them: a posting in Japanese can have a line for who speaks it.
 */
const byLetters = (letters: string): string | undefined =>
  LETTERS.find(
    ([, own, oneIn = 100]) => (letters.match(own)?.length ?? 0) * oneIn >= letters.length,
  )?.[0];

/**
 * The language a text is in, by its English name: none where it's English, or as much English. One
 * with a few lines in English about the company is in the language of the rest, and one that says it
 * all twice isn't: so its sentences are counted, as some languages take more words, or letters.
 */
export function languageOf(text: string): string | undefined {
  const sentences = text
    .split(/\n|(?<=[.!?])\s|(?<=[。！？])/)
    .map((it) => it.toLowerCase().match(WORD) ?? []);
  const words = sentences.flat();
  const saidIn = (foundIn: FoundIn) => sentences.filter((it) => foundIn(it).length > 0).length;
  let most: { name: string | undefined; foundIn: FoundIn; found: readonly string[] } | undefined;
  for (const [name, foundIn] of ANY_IN) {
    // A word has many letters, so those are counted by the sentences with any.
    if (foundIn === LETTERS_IN && most !== undefined && saidIn(foundIn) <= saidIn(most.foundIn)) {
      continue;
    }
    const found = foundIn(words);
    const least = most === undefined ? ENOUGH : most.found.length + 1;
    if (found.length >= least && differentIn(found) >= DIFFERENT) most = { name, foundIn, found };
  }
  if (most === undefined) return undefined;
  const { name, foundIn, found } = most;
  const moreSo = sentences.map((it) => foundIn(it).length - ENGLISH_IN(it).length);
  const inIt = moreSo.filter((by) => by > 0).length;
  const inEnglish = moreSo.filter((by) => by < 0).length;
  return inIt >= Math.max(1, 2 * inEnglish) ? (name ?? byLetters(found.join(''))) : undefined;
}
