import { plainWords } from '../../src/feed/plain-words';
import { seenOf } from './page-heading';

/*
 * Whether a site takes other companies' jobs, by what its front page has to press: a job board or an
 * agency has "Post a job", or a way in for employers beside one for who's looking for work.
 */

/** What there is to press on a page, with what's in it: a picture too, as often as not. */
const PRESSED =
  /<(a|button)(?![\w-])(?:[^<>"']|"[^"<]*"|'[^'<]*')*>((?:(?!<(?:a|button)(?![\w-]))[\s\S]){0,4000}?)<\/\1\s*>/gi;
/** What's beside its words, or between them: an arrow, "Post a job (free)", "Bewerber:innen". */
const NO_WORDS = /[^\p{L}'’]+/gu;

const only = (...words: readonly string[]) => new RegExp(`^(?:${words.join('|')})$`, 'iu');
/** What asks for a company's job, or offers it people. */
const POSTS = only(
  '(?:advertise|list|post) (?:a|your) (?:free )?(?:job|opening|position|vacancy)(?: (?:ad|now|(?:for )?free))?',
  'post jobs?',
  '(?:i want to )?hire (?:candidates|freelancers|staff|talent)',
  'request staff|looking for staff|staffing request',
  '(?:jetzt )?stellen?(?:angebote?|anzeigen?)? (?:aufgeben|inserieren|schalten)',
  'personalanfrage|(?:zum )?kandidatenbörse',
  'plaats (?:een |je )?vacature|(?:gratis )?vacature plaatsen',
  // An insurer has a way in for employers too, and a builder for its clients, but of the Dutch sites
  // seen with jobs, none did.
  '(?:voor )?werkgevers|voor opdrachtgevers|personeel aanvragen',
  // An ad alone can be for a car, and is what a newspaper sells.
  "(?:déposer|publier) une (?:annonce d['’]emploi|offre(?: d['’]emploi)?)",
  'publicar (?:una )?(?:empleo|oferta(?: de (?:empleo|trabajo))?|vacante|vaga)',
  'dodaj (?:ofertę|ogłoszenie)(?: pracy)?',
  '(?:добавить|разместить) вакансию',
  'pasang (?:iklan )?lowongan(?: kerja)?',
);
/**
 * The same in Japanese, where it's part of what's pressed: "to whoever hires at a company", "list
 * your job here", "companies looking for people".
 */
const POSTS_IN_JAPANESE = new RegExp(
  [
    '採用(?:の?ご)?担当者?(?:様|の?方)',
    // Not of a product: "製品の採用をご検討の方"
    '(?<!(?:システム|商品|材料|製品|部品)の?ご?)採用(?:のご相談|をお考え|をご検討)',
    // Not a broker's, whose are companies or property: "M&A案件を掲載する"
    '(?:求人|(?<!(?:M A|Ｍ Ａ|不動産|投資)の?)案件)(?:広告)?(?:の|を)?掲載(?:$|する|について|の|はこちら|希望)',
    '(?:エンジニア|人材|医師|看護師) ?を ?(?:お探し|お求め|依頼)',
    '求人(?:企業|募集中の企業)様',
  ].join('|'),
  'u',
);
/**
 * The ways in for companies and for who's looking for work, in one language. A company can have
 * either by itself: an insurer one for the employers whose people it insures, any one for candidates.
 * Where the first could be for its customers, as a bank's "Entreprises" beside "Particuliers", both
 * have to say who they're for.
 */
const WAYS_IN = [
  [
    "(?:(?:for|resources for|i['’]m an) )?(?:healthcare )?employers?",
    "(?:for |i['’]m a )?(?:candidates?|job ?seekers?|talent)",
  ],
  // An agency's clients: a firm that shows its own has "Careers" beside them, not "Candidates".
  ['(?:for )?clients', '(?:for )?candidates?'],
  [
    '(?:für )?arbeitgeber(?: ?innen)?',
    '(?:für )?(?:bewerber(?: ?innen)?|jobsuchende|kandidat(?:en| ?innen))|für (?:pflege)?fachkräfte',
  ],
  // There a "Fachkraft" can be who works at one already.
  [
    'für einrichtungen',
    'für (?:bewerber(?: ?innen)?|jobsuchende|kandidat(?:en| ?innen)|pflegefachkräfte)',
  ],
  [
    'für (?:firmen|kunden|unternehmen)',
    'für (?:bewerber(?: ?innen)?|jobsuchende|kandidat(?:en| ?innen)|(?:pflege)?fachkräfte)',
  ],
  [
    '(?:voor )?(?:opdrachtgevers?|werkgever)',
    '(?:voor )?(?:kandida(?:at|ten)|professionals|werknemers?|werkzoekenden?)',
  ],
  // An employer has one of its own, of people to write to once a job opens.
  ['(?:für )?arbeitgeber|für (?:firmen|kunden|unternehmen)', '(?:zum )?kandidatenpool'],
  ['voor bedrijven', 'voor (?:kandidaten|werknemers|werkzoekenden)'],
  [
    '(?:accès |espace |pour les )?(?:employeurs?|recruteurs?)',
    '(?:accès |espace |pour les )?candidats?',
  ],
  ['entreprise', 'candidat'],
  ['(?:accès |espace |pour les )entreprises?', '(?:accès |espace |pour les )candidats?'],
  ['(?:dla )?pracodawc(?:y|ów)', '(?:dla )?kandydat(?:a|ów)'],
  ['dla firm', 'dla kandydat(?:a|ów)'],
  ['(?:для )?работодател(?:и|ям|ей)', '(?:для )?соискател(?:и|ям|ей)'],
].map((words) => words.map((each) => only(each)));
/**
 * The same in Japanese. A university has a way in for companies too, and one for its students, and a
 * builder one for the companies it builds with.
 */
const WAYS_IN_JAPANESE = [
  /(?<!仕入先|協力|取引先|提携|パートナー)企業(?:の)?(?:ご担当者?)?(?:様|の方)(?:へ|はこちら)?$/u,
  /(?:仕事|求人)を(?:お)?探|求職者|(?:スタッフ|派遣)登録/u,
];

/**
 * A university's ways in for who's to be its student, is one, or was. Beside them a "Bewerber" is
 * who wants to be, and "Für Unternehmen" is for who hires its graduates.
 */
const FOR_STUDENTS = [
  only(
    '(?:(?:current|for|future|prospective) )?students|alumni',
    '(?:für |voor )?(?:studenten|studieninteressierte|studierende)|studium',
    '(?:accès |espace |pour les )?étudiants?',
    'dla (?:absolwent|student)(?:a|ów)',
    '(?:для )?(?:абитуриент|выпускник|студент)(?:ам|ов)',
  ),
  /受験生|在学生|卒業生/u,
];

/** Whether a front page asks other companies for their jobs. */
export function takesJobs(page: string): boolean {
  const pressed = [...seenOf(page).matchAll(PRESSED)].map(([, , inside = '']) =>
    plainWords(inside).replace(NO_WORDS, ' ').trim(),
  );
  const has = (what: RegExp) => pressed.some((words) => what.test(words));
  return (
    has(POSTS) ||
    (!FOR_STUDENTS.some((one) => has(one)) &&
      (has(POSTS_IN_JAPANESE) ||
        [...WAYS_IN, WAYS_IN_JAPANESE].some((sides) => sides.every((one) => has(one)))))
  );
}
