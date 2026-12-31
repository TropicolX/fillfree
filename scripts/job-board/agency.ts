import type { Markup } from '../../src/boards/description';
import { inCharacters, plainWords } from '../../src/feed/plain-words';
import { NOT, SAYS_OTHERS } from './front-words';
import { takesJobs } from './takes-jobs';
import { isUndisclosed } from './undisclosed';

/*
 * Whether the jobs on a site are other companies': a recruitment agency's, or a job board's. A row
 * would name the agency as the employer, and the job is often on the employer's own site too. No
 * one thing tells all of them, so there are three to ask: the site's front page, its postings, and
 * the name they're under.
 */

/** Up to three words between others: "vetted full-stack developers". */
const SOME = String.raw`(?:[\p{L}\d'’-]{1,30} ){0,3}`;

/**
 * Who an agency says it connects. Not "Connect with our talent team", nor who a product connects:
 * "healthcare professionals", "patients with specialists".
 */
const CONNECTS = String.raw`connect(?:s|ing)? (?!(?:with|to) (?:us|our)(?!\p{L}))${SOME}(?:talents?(?! (?:acquisition|communit|network|team))|candidates|(?:top|leading) employers|(?:it|qualified|skilled|tech|technical|top) (?:professionals|specialists))(?!\p{L})`;
/** What an agency calls itself, in the languages most of them do. */
const AGENCY = [
  'recruit(?:ment|ing)[ -](?:agenc|speciali|partner|consult|expert|firm|compan|business|solution|service|boutique)',
  'recruitment (?:&|and) (?:consult|selection)',
  'recruitment ?/ ?consult',
  'recruitment (?:ltd|limited)',
  "(?<!we(?: a|['’])re )recruiting the people that",
  '(?:it|tech|technology|engineering|manufacturing|specialist|executive) recruiters',
  'staffing',
  '(?:executive|retained) search',
  'head[ -]?hunt',
  'talent (?:partners?|solutions|agency)',
  'workforce solutions',
  'hr[ -]consult',
  'placement (?:firm|agency|consult)',
  'employment agency',
  CONNECTS,
  `(?:pre-?)?vetted (?!by )${SOME}(?:developers|engineers|consultants|talent|freelancers|professionals|profiles)(?!\\p{L})`,
  // Dutch
  'uitzendbureau',
  'detacher',
  'werving (?:&|en) selectie(?!pro)',
  'recruitment-?bureau',
  'rekruteringskantoor',
  'bij toonaangevende (?:werk|opdracht)gevers',
  'wij matchen',
  'verbindt talent en bedrijven',
  // German
  'personal(?:beratung|vermittlung|dienstleist)',
  'arbeitsvermittl',
  // French
  '(?:cabinet|agence|firme|conseil en|placement et) (?:de )?recrutement',
  '(?<!processus de )recrutement (?:it|informatique|tech)',
  "(?:agences?|emplois?) (?:d[’']|en )?intérim",
  // Swedish
  'bemanning',
  'rekryterings(?:bolag|företag|byrå|- och (?!urval))',
  // Italian, Spanish, Portuguese, Polish, Hungarian and Indonesian
  'agenzia (?:per il|del|di) lavoro',
  '(?<!process[io] di )ricerca (?:e|&) selezione',
  '(?<!procesos? de (?:reclutamiento y )?)selección de personal',
  'trabalho temporário',
  '(?<!processos? de )recrutamento e seleção',
  'agencja (?:pracy|rekrutacyjna)',
  'fejvadász',
  'portal lowongan',
  'lowongan kerja ter(?:baru|lengkap)',
  // Of work by the job, in the languages it's offered in
  '(?:trusted|tech) freelancers',
  'plat[et]?forme? (?:für )?freelance',
  'freelance (?:jobs|missions?|opdrachten)',
  '(?:missions?|jobs|projekte|opdrachten) freelance',
  'contract jobs outside',
  'contracts for it contractors',
];

/** What it recruits for: "IT recruitment". Not "our tech recruitment process", an employer's. */
const FIELDS =
  'it|tech|technology|technical|engineering|construction|manufacturing|automation|cloud|digital|data|sap|salesforce|energy|specialist|professional|global|international|computer|assets';
const RECRUITS = `(?:${FIELDS})[ -](?:recruit(?:ment|ing)|rekrutierung)(?![ -](?:pro[cz]ess|software|platt?form|team|event|campaign|tool|system|website|marketing))`;
const RECRUITS_IN = String.raw`recruit(?:ment|ing) in (?:der )?(?:ai|it|tech)(?!\p{L})`;

const anyOf = (words: readonly string[], notAfter = '') =>
  new RegExp(`(?<!\\p{L})${notAfter}(?:${words.join('|')})`, 'iu');
const SAYS_SO = anyOf([...AGENCY, RECRUITS, RECRUITS_IN, 'job ?board'], NOT);

/** What only agencies' sites are built with, by what their pages have from it. */
const BUILT_FOR_THEM =
  /\b(?:haleymarketing\.com|vincere(?:-digital)?\.io|staffingfuture\.co|sourceflow\.co|shazamme\.io|bullhornstaffing|smartjobboard)|\bset_bullhorn_api|\/plugins\/[\w-]*bullhorn|\/themes\/workscout/i;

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
export function isForOthers(page: string): boolean {
  const said = saidOf(page);
  return (
    [SAYS_SO, SAYS_OTHERS].some((what) => what.test(said)) ||
    BUILT_FOR_THEM.test(page) ||
    takesJobs(page)
  );
}

/**
 * Who places people (temp agencies too), or lists others' jobs as its own, under a name with no word
 * for it: those with the most sites or jobs, of the ones a crawl of the web saw and runs of the
 * collector read. Not a consultancy, whose own people do its work, nor a site people offer their own
 * lessons or trade on.
 */
const PLACERS = [
  '300north',
  'abroad jobs',
  'acceler8',
  'accent jobs',
  'actalent',
  'adecco',
  'aditech',
  'aerotek',
  'alligoric',
  'alphaconsult',
  'alpha-engineering kg',
  'alpha-med niederlassung',
  'aston carter',
  'aya locums',
  'big next step',
  'bright professionals',
  'cathcart technology',
  'cavendish professionals',
  'cobuilders',
  'codeguild',
  'comaen',
  'computerpeople',
  'copello',
  'cyberunity',
  'deltaplan consulting',
  'dexian',
  'einwandern-schweiz',
  'empleos ?disponibles',
  'experis',
  'express employment',
  'flextra',
  'focus staff',
  'gi group',
  'greenkey resources',
  'harvey nash',
  'hireclout',
  'insight global',
  'intro personeel',
  'job refresh',
  'job squad',
  'job talent',
  'jober group',
  'jobs ohne ausbildung',
  'jobspointer',
  'k2 partnering',
  'keepitup',
  'kelly mitchell',
  'kgressources',
  'matchtech',
  'medamicus',
  'medecho',
  'mesope',
  'müntener & thomas',
  'nigel frank',
  'no[eë]l franklin',
  'notificai',
  'oddwork',
  'oliver james',
  'overture partners',
  'pacura (?:doc|med)',
  'peoplebank',
  'persol',
  'persona service',
  'personal service psh',
  'personalhaus',
  'pertemps',
  'pharmaguidances',
  'piper companies',
  'planet (?:group|pharma)',
  'pridestaff',
  'procare usa',
  'psh personal',
  'randstad',
  'ras tempo',
  'recx',
  'robert (?:half|walters)',
  'rocket match',
  'royal coders',
  'skillfinder',
  'staff relief',
  'startup jobs',
  'stellenangebote vertrieb',
  'steuerpioniere',
  'stride resource',
  'synsel',
  'system one',
  'teamlease',
  'techdigital',
  'techknowledgehub',
  'tecjobz',
  'teksystems',
  'top stack',
  // The system some of them use, where nobody gave it a name
  'tracker-rms',
  'transport select',
  'triad help wanted',
  'tritec hr',
  'urban linker',
  'urbanpro',
  'vacatures helmond',
  'volt information',
  'wanderly',
  'work at home vintage',
  'workzone24',
  'wr vacatures',
  'youngcapital',
  'zachary piper',
  'zaddy solutions',
  'zp group',
];
/**
 * At the start of a name, as an employer's own can end with one: "Blue Planet Group". Some have a
 * word before theirs in other countries: "Groupe Randstad", "Fundación Adecco".
 */
const PLACER = new RegExp(
  String.raw`^(?:(?:the|groupe|grupp?o|fundaci[oó]n?) )?(?:${PLACERS.join('|')})(?!\p{L})`,
  'iu',
);

/**
 * What an agency's own name has. "Recruitment" is enough there, where a front page can have it of
 * its own jobs: but for a part of an employer that does it.
 */
const NAMED = anyOf([
  ...AGENCY,
  String.raw`recruit(?:ment|ing|ers?)(?!\p{L})(?![ -](?:department|team))`,
  'recrutement',
  '(?<!careers )resourcing',
  'freelance',
  'job ?board',
  // Portuguese for jobs. Not the Dutch "vacatures", which many employers call their own page.
  'empregos',
  String.raw`(?<!(?:of|and|&) )manpower(?:group)?(?!\p{L})`,
  // Whose it is, without saying who
  String.raw`client of(?!\p{L})`,
]);
/** The whole of a name, that an employer can have among other words. */
const NAMED_ONLY = /^(?:futuria|good company|hays(?: (?:ag|plc|professional solutions))?)$/i;

/** Whether the name a job is under is an agency's or a job board's, or says it won't say. */
export const isAgencyName = (company: string): boolean => {
  const name = company.trim();
  return NAMED.test(name) || PLACER.test(name) || NAMED_ONLY.test(name) || isUndisclosed(name);
};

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
