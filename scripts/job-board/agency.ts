import type { Markup } from '../../src/boards/description';
import { plainWords } from '../../src/feed/plain-words';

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
const META = /<meta\b[^<>]*>/gi;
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

/** A few words between: "our multinational client", "notre client final". */
const FEW = String.raw`(?:[\p{L}\d'’-]{1,30} ){0,3}`;
/** What a team or a skill is called after an employer's own clients: "our client services team". */
const ITS_OWN = String.raw`(?![ -](?:advis|base|care|deliver|engage|experience|facing|partner|portfolio|relation|service|side|solution|success|support|team))`;

/**
 * A posting's words for whose job it is. It's one client it speaks of: many employers say what they
 * do for their clients.
 */
const CLIENTS = new RegExp(
  [
    String.raw`(?:our|my) ${FEW}client\b${ITS_OWN}`,
    String.raw`(?:one|some) of (?:our|my) ${FEW}clients`,
    String.raw`notre ${FEW}client\b`,
    String.raw`un de nos ${FEW}clients`,
    String.raw`unser ${FEW}kunde\b`,
    String.raw`(?:unserem|für unseren) ${FEW}kunden\b`,
    String.raw`(?:onze|mijn) ${FEW}(?:klant|opdrachtgever)\b`,
    String.raw`nuestro ${FEW}cliente\b`,
    String.raw`nostro ${FEW}cliente\b`,
    String.raw`nasz(?:ego|emu)? ${FEW}klienta?\b`,
    String.raw`vår ${FEW}kund\b`,
  ]
    .map((words) => String.raw`(?<!\p{L})${words}`)
    .join('|'),
  'iu',
);

/** A posting's words, near enough: its tags out, escaped or not. */
const wordsOf = ({ markup }: Markup): string =>
  markup
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<[^<>]*>|&nbsp;|\s/gi, ' ')
    .replace(/ {2,}/g, ' ');

/** Whether a posting is for a client of whoever wrote it. */
export const isForClient = (posting: readonly Markup[]): boolean =>
  posting.some((piece) => CLIENTS.test(wordsOf(piece)));
