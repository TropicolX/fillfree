/*
 * What a site's front page says of it to search engines where its jobs are other companies', whatever
 * the work: what agencies, temping firms and job boards call themselves and offer, by language. An
 * employer has some of these words for its own jobs too, "our healthcare recruitment team" or "Jobs
 * in unserer Jobbörse", so only what employers don't say is here.
 */

/** Up to four words between others: "connects young ship’s cooks with employers". */
const SOME = String.raw`(?:[\p{L}\d'’-]{1,30} ){0,4}`;

const ENGLISH = [
  'locum tenens',
  '(?:health ?care|legal|accounting|education|finance|sales|dental|veterinary|maritime|aviation|hospitality|catering) recruit(?:ers|ment)(?! (?:team|process|event|day|campaign|department|cent(?:er|re)|page|portal|site|website))',
  '(?:physicians?|medical) recruiters',
  'travel (?:nurs(?:e|es|ing)|therapy|healthcare) (?:jobs|agency|assignments|positions)',
  '(?:chef|nanny|nannies|nursing|temp|temping|job|teaching|supply|driving|hospitality|maid|labou?r|crewing|tutor|tutoring) agenc(?:y|ies)',
  '(?:job|nanny|staff|talent|nurse|physician|teacher|overseas|crew|permanent) placements?(?! (?:year|student))',
  'placement services',
  'temp to perm',
  'contract, permanent',
  'nann(?:y|ies) (?:services|for hire)',
  // "14,312 jobs in India"
  String.raw`\d[\d,.]{3,12}\+? (?:active |live |new |open |verified )?jobs (?:across|available|from|in)`,
  '(?:jobs? portal|job site|jobs? website) (?:connecting|designed|for|in|that)',
  '(?:maritime|free) job portal|(?:#|no\\. ?)1 (?:[a-z]{1,20} ){0,3}jobs? portal',
  '(?:free )?job advertis(?:ement|ing) (?:platform|site|website)',
  'latest job vacancies',
  'latest (?:[a-z]{1,20} )?jobs in india',
  'jobs with (?:leading|top|us) companies',
  'job ?seekers (?:and|with) (?:companies|employers|recruiters)|connects? job ?seekers',
  `connects? ${SOME}(?:and|with) (?:companies|employers|${SOME}(?:career|job) opportunities)`,
  'connect qualified',
];

const GERMAN = [
  '(?<!(?:keine|nicht|ohne|statt) )zeitarbeit',
  'arbeitnehmerüberlassung',
  'personal(?:service|verleih|leasing|experte|lösung|management)',
  'temporär(?:büro|stellen|arbeit)|temporär und fest',
  'leiharbeit',
  // Not "unsere Jobbörse", an employer's own
  '(?:it-|größte |regionale )jobb(?:ö|oe)rse|(?:die )?jobb(?:ö|oe)rse (?:für|in) ',
  'jobplattform',
  'stellen(?:markt|portal) für',
  '(?:ärzte?|arzt|jobs?|stellen)-?vermittlung',
  'bringen bewerber',
  'verbinden (?:bewerber|fachkräfte|talente)',
  'jobs für fachkräfte',
  'headhunter',
];

const DUTCH = [
  'uitzend(?!ing)',
  'vacature(?:platform|site|bank)(?! (?:van|voor) )',
  '(?:leukste|mooiste|technische) vacatures (?:in|voor) ',
  'vacatures? in (?:de )?(?:techniek|bouw|nederland)',
  'duizenden vacatures',
  'banen en vacatures',
  '(?:mooie|tijdelijke) opdrachten',
  'interim (?:&|en|professionals)',
  'selectie(?:bureau|kantoor)',
  'rekrutering en selectie',
  'bedrijven en opdrachtgevers',
  'bemiddel',
];

const FRENCH = [
  "missions? (?:d['’]|en )?intérim",
  "(?<!par )intérim(?: (?:&|et)|,)|(?:agence|travail|emploi|recrutement|spécialiste) (?:en |de l['’])?intérim",
  "site (?:d['’])?(?:offres? d['’])?emploi (?:dédié|des|du|en|pour|spécialisé)",
  'site .{0,12}dédié aux professionnels',
  "les offres d['’]emploi (?:du )?secteur",
  "offres d['’]emploi .{0,20}dans (?:la|toute la) filière",
  'conseil en acquisition de talents',
  'accompagne les (?:cabinets|entreprises) et les candidats',
];

const SPANISH_AND_PORTUGUESE = [
  'trabajo temporal',
  'empresas y candidatos|candidatos y empresas',
  'bolsa de (?:empleo|trabajo) para',
  'vagas de emprego (?:abertas )?em',
  'portal de empreg',
  String.raw`\d[\d.]{0,12} ofertas de emp(?:rego|leo) e[mn]`,
];

/** With Ukrainian and Kazakh. */
const RUSSIAN = [
  'свежие вакансии',
  'поиск (?:работы|сотрудников)',
  'агрегатор (?:доступных )?вакансий',
  'кадровое агентство',
  'подбор персонала',
  'дошка оголошень',
  'жұмыс табу',
];

const OTHERS = [
  // Danish, Norwegian and Swedish
  'vikar(?:byrå|bureau|er)',
  'rekrutteringsb(?:ureau|yrå)',
  'karriärpartner',
  // Greek, Indonesian and Hindi in Latin letters
  'αγγελίες εργασίας|εύρεση εργασίας',
  '(?:info(?:rmasi)?|situs) (?:loker|lowongan)|loker terbaru',
  'sarkari (?:jobs?|naukri)',
  // Hebrew: a jobs site, a placement company, manpower
  '(?:אתר|לוח) דרושים',
  'חברת השמה',
  '(?:גיוס ו)?השמה (?:ו?גיוס|ל)',
  'כוח אדם',
  // Arabic and Persian: "jobs in Saudi Arabia", "jobs today", "who’s looking for work"
  'وظائف (?:السعودية|الخليج|اليوم|خالية)',
  'والباحثين عن عمل',
  'کاریابی',
];

/** Japanese has no spaces between its words, so these can be anywhere. */
const JAPANESE = [
  '人材(?:サービス|マッチング|派遣|紹介)',
  '職業紹介',
  '紹介予定派遣',
  '派遣(?:会社|求人|社員|情報|・(?:紹介|転職)|の(?:お仕事|求人))|(?:紹介|転職)・派遣',
  '転職(?:エージェント|サイト|サポート|ナビ|なら|支援)',
  '(?:キャリア|フリーランス|求人)エージェント',
  '求人・転職|(?:検索|お仕事求人)サイト|求人を?多数',
  '(?:お?仕事|求人)(?:情報)?(?:探し|検索)なら|お仕事(?:情報|探し|検索)',
  '求人情報なら',
  '(?:バイト|パート)探し',
  '案件(?:紹介|情報|検索|・求人)',
  'フリーランス(?:エンジニア|向け|専門)',
];

const SPACED = [
  ...ENGLISH,
  ...GERMAN,
  ...DUTCH,
  ...FRENCH,
  ...SPANISH_AND_PORTUGUESE,
  ...RUSSIAN,
  ...OTHERS,
];

/** What tells, in what a front page says of its site, that its jobs are other companies'. */
export const SAYS_OTHERS = new RegExp(
  String.raw`(?<!\p{L})(?:${SPACED.join('|')})|${JAPANESE.join('|')}`,
  'iu',
);
