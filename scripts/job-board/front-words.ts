/*
 * What a site's front page says of it to search engines where its jobs are other companies', whatever
 * the work: what agencies, temping firms and job boards call themselves and offer, by language. An
 * employer has some of these words for its own jobs too, "our healthcare recruitment team" or "Jobs
 * in unserer Jobbörse", so only what employers don't say is here.
 */

/** Up to four words between others: "connects young ship’s cooks with employers". */
const SOME = String.raw`(?:[\p{L}\d'’-]{1,30} ){0,4}`;

/** Not an employer's own: "in unserer Jobbörse für Köche", "our new job portal in Norway". */
const NOT_OURS = String.raw`(?<!(?<!\p{L})(?:our|unser(?:e[mnrs]?)?|ons|onze|notre|nosso) (?:[\p{L}-]{1,30} )?)`;

/** "In" as a whole word: not the start of "India" or "Empresa". */
const IN = String.raw`(?:e[mn]|in)(?!\p{L})`;

const ENGLISH = [
  'locum tenens',
  `${NOT_OURS}(?:accounting|education|health ?care|hospitality|legal|maritime) recruit(?:ers|ment)(?! (?:at|team|process|event|day|campaign|department|cent(?:er|re)|page|portal|site|website))`,
  `${NOT_OURS}(?:physicians?|medical) recruiters`,
  'travel (?:nurs(?:e|es|ing)|therapy|healthcare) (?:jobs|agency|assignments|positions)',
  '(?:chef|nanny|nannies|nursing|temp|temping|job|teaching|driving|hospitality|maid|labou?r|crewing|tutor|tutoring) agenc(?:y|ies)',
  '(?<!student )(?:nanny|staff|talent|nurse|physician|teacher|overseas|crew|permanent) placements?(?! (?:year|student))',
  'temp to perm',
  'nann(?:y|ies) (?:services|for hire)',
  // "14,312 jobs in India", but not a summer's, nor what a company does for a country
  String.raw`(?<![\d,.])(?<!(?:creat(?:e[ds]?|ing)|support(?:s|ed|ing)?|sustain(?:s|ed|ing)?) (?:(?:about|almost|around|more than|nearly|over|some|up to) )?)(?!20\d\d )\d[\d,.]{3,12}\+? (?:active |live |new |open |verified )?jobs (?:across|available|from|${IN})`,
  `${NOT_OURS}(?:jobs? portal|jobs? website) (?:connecting|designed|${IN})`,
  '(?:maritime|free) job portal|(?:#|no\\. ?)1 (?:[a-z]{1,20} ){0,3}jobs? portal',
  'job advertis(?:ement|ing) (?:platform|site|website)',
  // By itself it's an employer's list of its own.
  `latest job vacancies (?:across|${IN})`,
  String.raw`latest (?:[a-z]{1,20} )?jobs in india(?!\p{L})`,
  'jobs with (?:leading|top|us) companies',
  'job ?seekers (?:and|with) (?:companies|employers|recruiters)|connects? job ?seekers',
  // Not investors, nor brokers, which is what a product does
  `connects? ${SOME}(?:applicants|graduates|nurses|professionals|teachers|workers) (?:and|with) (?:companies|employers)`,
  // Not "Connect with us", nor "your skills with"
  `connects? (?!(?:our|to|with|your) )${SOME}with ${SOME}(?:career|job) opportunities(?! with(?:in)? )`,
  'connect qualified (?:cooks|drivers|nurses|people|staff|workers)',
];

const GERMAN = [
  'zeitarbeit',
  'arbeitnehmerüberlassung',
  // A town hall has a "Personalservice" too, for its own people.
  'personal(?:verleih|leasing|experte|lösung)|personal(?:service|management) (?:gmbh|in )',
  'temporär(?:büro|stellen|arbeit)|temporär und fest',
  'leiharbeit',
  '(?:it-|größte |regionale )jobb(?:ö|oe)rse',
  `${NOT_OURS}(?:jobb(?:ö|oe)rse (?:für|in) |jobplattform für |stellen(?:markt|portal) für)`,
  '(?:ärzte?|arzt|jobs?|stellen)-?vermittlung',
  'bringen bewerber',
  'verbinden (?:bewerber|fachkräfte|talente)',
  'jobs für fachkräfte(?!,| bei | und )',
];

const DUTCH = [
  'uitzend(?!ing)',
  `${NOT_OURS}vacature(?:platform|site) voor `,
  // With whose they are after the trade: "in de zorg bij Northwind", but not "bij jou in de buurt"
  String.raw`(?:leukste|mooiste) vacatures (?:in|voor) (?![^|\n.!?]{0,60}(?<!\p{L})bij (?!(?:jou|leuke|onze|toonaangevende|de (?:beste|leukste|mooiste))(?!\p{L})))`,
  'duizenden vacatures',
  // Not in the guard for them all: an "uitzendbureau bij jou in de buurt" is an agency.
  '(?:banen en vacatures|tijdelijke opdrachten)(?! bij (?!toonaangevende ))',
  'interim professionals',
  'selectie(?:bureau|kantoor)',
  'rekrutering en selectie',
  'bedrijven en opdrachtgevers',
  // An estate agent's or an insurer's is of something else.
  '(?:arbeids|personeels)bemiddel|bemiddeling van (?:personeel|vakkrachten)',
];

const FRENCH = [
  "missions? (?:d['’]|en )?intérim",
  // Not as one of the kinds of contract there are: "CDI, CDD, intérim, stage"
  "(?<!par |[,/] ?|(?:cdi|cdd|et|ou) )intérim(?: (?:&|et)|,)|(?:travail|recrutement|spécialiste) (?:en |de l['’])?intérim",
  `${NOT_OURS}site (?:d['’])?(?:offres? d['’])?emploi (?:dédié|spécialisé)`,
  // A drug maker's is for those of health
  'site .{0,12}dédié aux professionnels(?! de (?:la )?santé)',
  "les offres d['’]emploi (?:du )?secteur",
  "offres d['’]emploi .{0,20}dans (?:la|toute la) filière",
  'conseil en acquisition de talents',
  'accompagne les (?:cabinets|entreprises) et les candidats',
];

const SPANISH_AND_PORTUGUESE = [
  // Not "bolsa de trabajo temporal", a town hall's own
  'empresas? de trabajo temporal',
  'empresas y candidatos|candidatos y empresas',
  `vagas de emprego (?:abertas )?${IN}`,
  String.raw`${NOT_OURS}portal de empregos?(?!\p{L}| d[aeo] )`,
  String.raw`\d[\d.]{3,12} ofertas de emp(?:rego|leo) ${IN}`,
];

/** With Ukrainian and Kazakh. */
const RUSSIAN = [
  'свежие вакансии(?! (?:в )?компании)',
  'поиска? работы(?! (?:в )?компании)',
  'агрегатор (?:доступных )?вакансий',
  'кадровое агентство',
  'подбор персонала',
  'дошка оголошень',
  'жұмыс табу',
];

const OTHERS = [
  // Danish, Norwegian and Swedish
  'vikarb(?:ureau|yrå)',
  'rekrutteringsb(?:ureau|yrå)',
  'karriärpartner',
  // Greek, Indonesian and Hindi in Latin letters
  'εύρεση εργασίας',
  'situs (?:loker|lowongan)|info(?:rmasi)? (?:loker|lowongan(?: kerja)?) (?:indonesia|terdekat)',
  'sarkari (?:jobs?|naukri)',
  // Hebrew: a jobs site, a placement company, manpower
  'אתר דרושים(?! של)',
  'חברת השמה',
  '(?:גיוס ו)?השמה (?:ו?גיוס|ל)',
  'חבר(?:ת|ות) כוח אדם',
  // Arabic and Persian: "jobs in Saudi Arabia", "jobs today", "who’s looking for work"
  'وظائف (?:السعودية|الخليج|اليوم)',
  'والباحثين عن عمل',
  'کاریابی',
];

/** Japanese has no spaces between its words, so these can be anywhere. */
const JAPANESE = [
  '人材(?:サービス|マッチング|派遣|紹介)',
  '職業紹介',
  '紹介予定派遣',
  // Not as one of the kinds of work there are: "正社員・派遣社員・パート"
  '(?<![・、,/／とや])派遣社員(?![・、,/／とや])',
  '派遣(?:会社|求人|情報|なら|・(?:紹介|転職)|の(?:お仕事|求人))|(?:求人|紹介|転職)・派遣',
  '転職(?:エージェント|サイト|サポート|ナビ|なら|支援)',
  '(?:キャリア|フリーランス|求人)エージェント',
  '求人・転職|(?:求人(?:情報)?検索|お仕事求人)サイト|求人を?多数',
  '(?:お?仕事|求人)(?:情報)?(?:探し|検索)なら|お仕事(?:探し|検索)',
  '求人情報なら',
  '(?:バイト|パート)探し',
  // Not a broker's, whose are companies or property: "M&A案件情報"
  '(?<!(?:[MＭ][&＆][AＡ]|不動産|投資)の?)案件(?:紹介|情報|検索|・求人)',
  // Not what's sold to them, as "フリーランス向け会計ソフト"
  'フリーランス(?:エンジニア|専門|向けの?(?:案件|求人|お?仕事))',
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

/** "No" and "without", by language. In Portuguese "no" is "in the". */
const NO = [
  String.raw`no(?! (?:portal|recrutamento|trabalho) )|never|not|without|(?:are|do|does|is|wo)n['’]t`,
  'keine?n?|nicht|ohne|statt|geen|niet|zonder',
  'ej|ikke|inget|inte|uden|utan|uten',
  'jamais|pas|sans|nunca|sin|não|sem|non|senza',
  'без|не|bez|nie|nem|bukan|tanpa|לא|ללא',
].join('|');
/** What can stand after one: "nicht über eine Zeitarbeit", "não somos uma empresa de …". */
const AN = String.raw`(?:(?:use|(?:work(?:ing)? )?with|met|mit|avec|siamo|somos|durch|über|par|por|przez|through|tramite|via|через) )?(?:d['’]|de |un['’]|(?:an?|e?en|eine?|ett?|uma?|un[ae]?) )?(?:(?:ag[eê]ncia|empresa) de )?`;
/**
 * What says a site isn't one of these: "keine Leiharbeit", "sans intérim", "no temp or crewing",
 * "ikke et vikarbureau".
 */
export const NOT = String.raw`(?<!(?<!\p{L})(?:${NO}) ${AN}(?:[\p{L}-]{1,30}(?:/| (?:en|ni|o|oder|of|or|ou|und) ))?)`;
/** In Japanese that comes after it: "人材派遣会社ではありません". */
const NOT_IN_JAPANESE = '(?!(?:会社)?(?:では|じゃ)(?:ありません|な[いく]))';

/** Whose what's said is, in any of the languages: "our hospitals", "nos agences". */
const OUR = String.raw`(?:our|unser(?:e[mnrs]?)?|ons|onze|nos|notre|noss[ao]s?|nuestr[ao]s?|наш\p{L}*)`;
/** Not the clients themselves but who looks after them: "our customer service", "Kundendienst". */
const LOOKS_AFTER = String.raw`(?!\p{L}*[ -]?(?:care|contact|dienst|service|support))`;
/**
 * What an agency or a job board calls its own as well: "jobs from our clients", "on our site". A
 * network is an employer's where it's of its places: "our network of hospitals".
 */
const ITS_CLIENTS = [
  String.raw`(?:(?!services? )[\p{L}-]{1,30} )?(?:auftraggeber|client|customer|klant|kund|opdrachtgever|parceir|partenaire|partner|заказчик|клиент|партн)${LOOKS_AFTER}`,
  String.raw`network(?!\p{L}| of (?!(?:(?!(?:and|serving|with) )[\p{L}\d,.+-]{1,30} ){0,3}(?:(?:businesses|clients|companies|customers|employers|recruiters)(?!\p{L})|partner)))`,
  String.raw`(?:database|(?:web)?site)(?!\p{L})`,
].join('|');
/**
 * And what it says of its own: "Travel nurse jobs at Northwind Hospital", "5,000 jobs across our
 * stores". Not "at your service".
 */
const AT_ITS_OWN = String.raw`(?!\p{L}*(?: (?:assignments?|jobs?|opportunit(?:y|ies)|positions?|roles?|vacanc(?:y|ies)|work))?(?: |(?<= ))(?:(?:at|within) (?!your service(?!\p{L})|(?:(?:leading|top) )?(?:clinics|facilities|hospitals|practices|schools)(?!\p{L}| of ))|(?:(?!(?:are|is|ist|sind|zijn|est|sont|es|son|é) )\p{L}{1,12} )?${OUR} (?!${ITS_CLIENTS})))`;

/** What tells, in what a front page says of its site, that its jobs are other companies'. */
export const SAYS_OTHERS = new RegExp(
  String.raw`(?<!\p{L})${NOT}(?:${SPACED.join('|')})${AT_ITS_OWN}|(?:${JAPANESE.join('|')})${NOT_IN_JAPANESE}`,
  'iu',
);
