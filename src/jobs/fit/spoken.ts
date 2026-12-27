import type { Profile } from '../../profiles/profile';
import { languageNamed, languagesNamed } from './words';

/*
 * The languages someone could work in, by the names a posting asks for them by (`LANGUAGES`),
 * however their profile names them: "German", "Deutsch", or "Allemand" on a resume in French.
 */

/**
 * Each language a posting asks for: its code, for what it's called in another, and what it calls
 * itself, written down here as a browser may not know: Chrome doesn't for Icelandic or Cantonese.
 */
export const LANGUAGE_NAMES: Readonly<
  Partial<Record<string, readonly [code: string, itself: string]>>
> = {
  Afrikaans: ['af', 'Afrikaans'],
  Arabic: ['ar', 'العربية'],
  Bengali: ['bn', 'বাংলা'],
  Bulgarian: ['bg', 'български'],
  Cantonese: ['yue', '粵語'],
  Catalan: ['ca', 'català'],
  Chinese: ['zh', '中文'],
  Croatian: ['hr', 'hrvatski'],
  Czech: ['cs', 'čeština'],
  Danish: ['da', 'dansk'],
  Dutch: ['nl', 'Nederlands'],
  English: ['en', 'English'],
  Estonian: ['et', 'eesti'],
  Filipino: ['fil', 'Filipino'],
  Finnish: ['fi', 'suomi'],
  French: ['fr', 'français'],
  German: ['de', 'Deutsch'],
  Greek: ['el', 'Ελληνικά'],
  Gujarati: ['gu', 'ગુજરાતી'],
  Hebrew: ['he', 'עברית'],
  Hindi: ['hi', 'हिन्दी'],
  Hungarian: ['hu', 'magyar'],
  Icelandic: ['is', 'íslenska'],
  Indonesian: ['id', 'Indonesia'],
  Italian: ['it', 'italiano'],
  Japanese: ['ja', '日本語'],
  Korean: ['ko', '한국어'],
  Latvian: ['lv', 'latviešu'],
  Lithuanian: ['lt', 'lietuvių'],
  Malay: ['ms', 'Melayu'],
  Marathi: ['mr', 'मराठी'],
  Norwegian: ['no', 'norsk'],
  Persian: ['fa', 'فارسی'],
  Polish: ['pl', 'polski'],
  Portuguese: ['pt', 'português'],
  Punjabi: ['pa', 'ਪੰਜਾਬੀ'],
  Romanian: ['ro', 'română'],
  Russian: ['ru', 'русский'],
  Serbian: ['sr', 'српски'],
  Slovak: ['sk', 'slovenčina'],
  Slovenian: ['sl', 'slovenščina'],
  Spanish: ['es', 'español'],
  Swahili: ['sw', 'Kiswahili'],
  Swedish: ['sv', 'svenska'],
  Tamil: ['ta', 'தமிழ்'],
  Telugu: ['te', 'తెలుగు'],
  Thai: ['th', 'ไทย'],
  Turkish: ['tr', 'Türkçe'],
  Ukrainian: ['uk', 'українська'],
  Urdu: ['ur', 'اردو'],
  Vietnamese: ['vi', 'Tiếng Việt'],
};

/** How well a language is spoken, where that's too little to work in it: "A2", "Basic", "Learning". */
const TOO_LITTLE = new RegExp(
  `(?<!\\p{L})(?:${[
    ...['a1', 'a2', 'basics?', 'beginners?', 'elementary', 'limited', 'learning', 'novice'],
    ...['grundkenntnisse', 'grundlagen', 'anfänger(?:in)?', 'basiskennis'],
    ...['grundläggande', 'nybörjare', 'grunnleggende', 'grundlæggende', 'begyn[nd]er'],
    ...['débutante?', 'élémentaire', 'limitée?', 'notions'],
    ...['básic[oa]s?', 'elemental', 'elementare', 'principiante', 'iniciante', 'noções'],
  ].join('|')})(?!\\p{L})`,
  'iu',
);

/** A script with no spaces between its words, so a name in it has none round it. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Thai}]/u;

/** Whether some words have this name in them, as a word or words of its own. */
const has = (said: string, name: string): boolean =>
  NO_SPACES.test(name)
    ? said.includes(name)
    : new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, 'iu').test(said);

/** What each language is called in another, by its code, as far as the browser knows it. */
function calledIn(within: string): (readonly [language: string, name: string])[] {
  const names = new Intl.DisplayNames([within], { type: 'language', fallback: 'none' });
  return Object.entries(LANGUAGE_NAMES).flatMap(([language, known]) => {
    const name = known === undefined ? undefined : names.of(known[0]);
    return name === undefined ? [] : [[language, name] as const];
  });
}

/** What each calls itself: "Deutsch", "français", "中文". */
const ITSELF = Object.entries(LANGUAGE_NAMES).flatMap(([language, known]) =>
  known === undefined ? [] : [[language, known[1]] as const],
);

/**
 * The languages of a profile someone could work in: those it lists, but for one it says they've
 * only begun, and the one it's written in (`writtenIn`), listed or not.
 */
export function languagesSpoken(
  { languages }: Pick<Profile, 'languages'>,
  writtenIn: string | undefined,
): ReadonlySet<string> {
  const listed = languages.filter(
    ({ name, proficiency }) => !TOO_LITTLE.test(`${name} ${proficiency}`),
  );
  const theirs = writtenIn === undefined ? undefined : languageNamed(writtenIn);
  const spoken = new Set(theirs === undefined ? [] : [theirs]);
  const [within] = (theirs === undefined ? undefined : LANGUAGE_NAMES[theirs]) ?? [];
  for (const { name } of listed) {
    // By its English name, else by its own, or by the one it has in the language of the profile.
    let found = languagesNamed(name).map(languageNamed);
    if (found.length === 0) {
      const called = [...ITSELF, ...(within === undefined ? [] : calledIn(within))];
      found = called.flatMap(([language, each]) => (has(name, each) ? [language] : []));
    }
    for (const each of found) spoken.add(each);
  }
  // Someone who speaks Cantonese speaks one of what a posting calls Chinese. The other way round
  // isn't sure.
  if (spoken.has('Cantonese')) spoken.add('Chinese');
  return spoken;
}
