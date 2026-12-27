import type { Markup } from '../../src/boards/description';
import { inCharacters, plainWords } from '../../src/feed/plain-words';

/*
 * Whether the jobs on a site are other companies': a recruitment agency's, or a job board's. A row
 * would name the agency as the employer, and the job is often on the employer's own site too. No
 * one thing tells all of them, so there are two to ask: the site's front page, and its postings.
 */

/** What an agency calls itself, in the languages most of them do. */
const AGENCY = [
  'recruit(?:ment|ing) (?:agenc|speciali|partner|consult|expert|firm|compan|business|solution|service)',
  'recruitment (?:&|and) (?:consult|selection)',
  'recruitment (?:ltd|limited)',
  '(?:it|tech|technology|engineering|manufacturing|specialist|executive) recruiters',
  'staffing',
  'executive search',
  'headhunt',
  'talent partners?',
  'placement (?:firm|agency|consult)',
  'employment agency',
  // Dutch
  'uitzendbureau',
  'detacher',
  'werving (?:&|en) selectie',
  'recruitment-?bureau',
  'rekruteringskantoor',
  // German
  'personal(?:beratung|vermittlung|dienstleist)',
  // French
  '(?:cabinet|agence|firme|conseil en|placement et) (?:de )?recrutement',
  'recrutement (?:it|informatique|tech)',
  "(?:agence|emplois?) (?:d[’']|en )?intérim",
  // Swedish
  'bemanning',
  'rekryterings(?:bolag|företag|byrå|- och)',
  // Italian, Portuguese, Polish and Hungarian
  'agenzia (?:per il|del|di) lavoro',
  'trabalho temporário',
  'agencja (?:pracy|rekrutacyjna)',
  'fejvadász',
];

/** What it recruits for: "IT recruitment". Not "our tech recruitment process", an employer's. */
const FIELDS =
  'it|tech|technology|technical|engineering|construction|manufacturing|automation|cloud|digital|data|sap|salesforce|energy|specialist|professional|global|international|computer|assets';
const RECRUITS = `(?:${FIELDS}) recruit(?:ment|ing)(?! (?:process|software|platform|team|event|campaign|tool|system|website|marketing))`;

const SAYS_SO = new RegExp(
  `(?<!\\p{L})(?:${[...AGENCY, RECRUITS, '(?<!not a )job ?board'].join('|')})`,
  'iu',
);

/** What only agencies' sites are built with, by what their pages have from it. */
const BUILT_FOR_THEM =
  /\b(?:haleymarketing\.com|vincere(?:-digital)?\.io|staffingfuture\.co|shazamme\.io|bullhornstaffing)|\bset_bullhorn_api|\/plugins\/[\w-]*bullhorn/i;

const TITLE = /<title\b[^<>]*>([^<]*)/i;
/** What it says can have a ">" of its own: "Jobs > Haarlem". */
const META = /<meta\b(?:[^<>"']|"[^"<]*"|'[^'<]*')*>/gi;
const IS_SAYING =
  /\b(?:name|property)\s*=\s*["']?(?:og:|twitter:)?(?:title|description|site_name)\b/i;
const CONTENT = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

/** What a front page says of its site to search engines and to who it's shared with. */
function saidOf(page: string): string {
  const tags = (page.match(META) ?? []).filter((tag) => IS_SAYING.test(tag));
  const contents = tags.map((tag) => {
    const [, double, single] = CONTENT.exec(tag) ?? [];
    return double ?? single ?? '';
  });
  return [TITLE.exec(page)?.[1] ?? '', ...contents].map(plainWords).join('\n');
}

/** Whether a site's front page says its jobs are other companies'. */
export const isForOthers = (page: string): boolean =>
  SAYS_SO.test(saidOf(page)) || BUILT_FOR_THEM.test(page);

/** Up to two words between: "our multinational client", "our new shipping client". */
const FEW = String.raw`(?:[\p{L}\d'’-]{1,30} ){0,2}`;
/** The clients that are programs, as many an employer of engineers has. */
const PROGRAMS = 'android|api|desktop|email|game|ios|mobile|native|thin|web';
/**
 * What a client that's a company comes before: what it does, or where it is, or what's its. "Our
 * client services team" and "our client onboarding" are an employer's own.
 */
const DOES = String.raw`(?=['’]s |\s?[\n,.:;()!]|\s[–—-]|\s(?:an?|are|based|builds|currently|develops|ha[sv]e?|in|is|looks|needs|offers|operates|provides|requires|seeks|speciali[sz]es|wants|we|wh(?:o|ich|ose)|will|with)(?!\p{L})|\s?$)`;

/**
 * A posting's words for whose job it is. It's one client it speaks of: many employers say what they
 * do for their clients. In most languages hardly a word can come between, as "notre service client"
 * and "nuestro servicio al cliente" are customer service.
 */
const CLIENTS = new RegExp(
  [
    String.raw`(?:our|my) ${FEW}(?<!(?<!\p{L})(?:${PROGRAMS}) )client${DOES}`,
    String.raw`(?:one|some) of (?:our|my) ${FEW}clients`,
    String.raw`notre (?:grand |nouveau )?client(?! (?:web|mobile|lourd|léger))`,
    String.raw`un de nos (?:grands |nouveaux )?clients`,
    String.raw`unser (?:\p{L}{1,30}er )?kunde`,
    String.raw`(?:unserem|für unseren) (?:\p{L}{1,30}en )?kunden`,
    String.raw`(?:onze|mijn) (?:\p{L}{1,30}e )?(?:klant|opdrachtgever)`,
    String.raw`nuestro cliente`,
    String.raw`nostro cliente`,
    String.raw`nasz(?:ego|emu|ym)? klient(?:a|owi|em)?`,
    String.raw`vår kunds?`,
  ]
    .map((words) => String.raw`(?<!\p{L})${words}(?!-?\p{L})`)
    .join('|'),
  'iu',
);

/** What starts or ends a line of a posting: a heading's words aren't the paragraph's after it. */
const LINES = /<\/?(?:br|div|h[1-6]|li|ol|p|section|t[dhr]|ul)\b[^<>]*>/gi;

/** A posting's words, near enough: line by line, without its tags or entities. */
const wordsOf = ({ markup }: Markup): string => {
  // Once for what's escaped, tags and all, then again for the entities in its words.
  const lines = inCharacters(markup).replace(/\s+/g, ' ').replace(LINES, '\n');
  return inCharacters(lines.replace(/<[^<>]*>/g, ' ')).replace(/[^\S\n]+/g, ' ');
};

/** Whether a posting is for a client of whoever wrote it. */
export const isForClient = (posting: readonly Markup[]): boolean =>
  posting.some((piece) => CLIENTS.test(wordsOf(piece)));
