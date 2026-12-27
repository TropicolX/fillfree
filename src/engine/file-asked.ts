import { madeOf, WHOSE, word, wordsOf } from './label-words';

/**
 * A file a site asks for so that it can fill its own form from it: "Autofill from resume",
 * "Import your CV to prefill". It names a resume and isn't the resume question: a resume given
 * there has the site write what it reads over what's been filled (Ashby's first file input is
 * one). "Auto" and "pre" may be joined to their word, set apart from
 * it, or hyphened with any dash: missing a reader costs the person their form, and catching one
 * too many only leaves them a file to attach. Not "important".
 */
const SITE_READS_IT =
  /\b((auto|pre)[\s\p{Pd}]*fill\w*|pre[\s\p{Pd}]*populat\w*|pars(e|es|ed|ing)|import(s|ed|ing)?)\b/u;

/*
 * The same three in the other languages a job board has its forms in, as German joins its words
 * ("Lebenslauf-Upload") and others end them in many ways. A site that fills its form from a file
 * is told by any word for filling in, reading out or taking over, but not by one for completing
 * the application, which is what any resume is asked for: "pour compléter votre candidature".
 */
const COMPLETING =
  '(?!\\p{L}* (?:\\p{L}+ )?(?:candidature|dossier|solicitud|candidatura|inscrição|aplikacj|zgłoszeni))';
const SITE_READS_ELSEWHERE = new RegExp(
  [
    'import(?!an)\\p{L}+|autocomplet|analysier|analyser|anali[sz]ar|analizza',
    'ausfüll|\\bfüll.*\\baus\\b|befüll|(aus|ein)(ge)?lesen|übernehm|automatisch erkennen',
    `rempli|complét(er|ez)${COMPLETING}`,
    `rellen|completar${COMPLETING}|extraer`,
    'invull|\\bvul\\b.*\\bin\\b|uitle[sz]',
    'preench|extrair',
    'compila(?!tion)|estra[ir]',
    'fyll|läs(a|er)? in\\b|\\bhämta',
    'udfyld|\\bfyld\\b|\\bhent',
    'täyt|täydennä',
    `wypełni|uzupełni${COMPLETING}`,
    'vypl[nň]',
  ].join('|'),
  'u',
);
/** The file's own name, in what's said of its box. */
const THE_FILE = [
  'cv|résumé|curriculum|currículum|currículo|vitae|lebenslauf|ansioluettelo|życiorys|životopis',
];

/*
 * What's said of any box with the same words: that it must be filled in ("CV (skal udfyldes)"). A
 * part of a label says that where it has nothing else to say: a word for filling in and one for
 * having to, in any order, and at most the file's own name and what's beside them. "Moins de champs
 * à remplir" has more to say, so it's not of this box. By language: filling in, having to, beside.
 */
const MUST_BE_FILLED = (
  [
    [
      'ausfüllen|ausgefüllt|auszufüllen',
      'bitte|unbedingt|erforderlich|pflicht|muss|müssen|auszufüllen',
      'ist|werden',
    ],
    [
      'remplir|rempli(?:e|s|es)?|remplissage|compléter|complété(?:e|s|es)?',
      'à|doit|doivent|obligatoire|obligatoirement|veuillez',
      'être|est|champ',
    ],
    [
      'rellenar|rellenarse|completar|completarse|relleno|rellenado',
      'a|por|debe|obligatorio|hay',
      'se|es|que|favor|campo|de',
    ],
    ['invullen|ingevuld', 'verplicht|moet|graag', 'is|worden'],
    ['preencher|preenchid[oa]|preenchimento', 'a|por|deve|obrigatório', 'é|ser|favor|campo|de'],
    ['compilare|compilat[oa]|compilazione', 'da|deve|obbligatoria|va', 'è|essere|campo'],
    ['fyllas?|ifyllas?|ifyllt', 'måste|ska|skall|obligatoriskt', 'i|att|vara'],
    [
      'fylle|fylles|utfylles|utfylt|udfylde|udfyldes|udfyldt',
      'må|skal|obligatorisk',
      'ut|å|at|være',
    ],
    ['täytettävä|täyttää', 'täytettävä|pakollinen|pitää', 'on|kenttä'],
    [
      '(?:wypełni|uzupełni)(?:enia|enie|ć|on[eay])',
      'do|wymaga|należy|trzeba|musi|proszę|obowiązkowe',
      'być|jest|pole',
    ],
    ['vyplnit|vyplnění|vyplněn[oý]?', 'nutno|nutné|třeba|povinné|k|musí|prosím', 'být|je|pole'],
  ] as const
).map(([filling, having, beside]) => ({
  filling: word([filling]),
  having: word([having]),
  beside: word([having, beside, ...THE_FILE, ...WHOSE]),
}));
const saysItMustBeFilled = (part: string): boolean => {
  const said = wordsOf(part);
  return MUST_BE_FILLED.some(
    ({ filling, having, beside }) =>
      madeOf(said, filling, beside) && said.some((each) => having.test(each)),
  );
};
/** The parts of a label, each with what sets it apart: brackets, a colon, a dash between spaces. */
const PARTS = /([()[\]:;,.!*]|\s\p{Pd}\s)/u;

/** What's said of them with the same words: that they meet the requirements ("uppfyller kraven"). */
const MEETS_REQUIREMENTS =
  /u?[po]pfyll\p{L}*|(rempli|preench|täyt)\p{L}* (\p{L}+ ){0,2}(critères|conditions|exigences|requisitos|vaatimu\p{L}+)/gu;
const COVER_LETTERS =
  /anschreiben|(motivations|bewerbungs)schreiben|lettre de motivation|carta de (presentación|motivación|apresentação|motivação)|(motivatie|sollicitatie)brief|lettera (di presentazione|di motivazione|motivazionale)|personligt brev|(følge|motivations|motivasjons|søknads)brev|saatekirje|hakemuskirje|list motywacyjny|(průvodní|motivační) dopis/u;
// "Curriculum" with no accent is English's too, for what a school teaches.
const RESUMES =
  /lebenslauf|currículum|curr[ií]culo|^curriculum$|(il|tuo|suo|tu|su) curriculum|hoja de vida|ansioluettelo|życiorys|životopis/u;

/**
 * The file some words ask for: the resume, the cover letter, or one the site reads to fill its
 * own form ("unknown"), or nothing where they say none.
 */
export function fileAsked(words: string): 'resume' | 'cover-letter' | 'unknown' | undefined {
  const less = words
    .split(PARTS)
    .map((part) => (saysItMustBeFilled(part) ? ' ' : part))
    .join('')
    .replace(MEETS_REQUIREMENTS, ' ');
  if (SITE_READS_IT.test(words) || SITE_READS_ELSEWHERE.test(less)) return 'unknown';
  if (/\bcover letter\b/.test(words) || COVER_LETTERS.test(words)) return 'cover-letter';
  // Letters past ASCII count as letters, so "résumé" is a word of its own.
  return /(?<![\p{L}\p{N}])(resume|résumé|cv|curriculum vitae)(?![\p{L}\p{N}])/u.test(words) ||
    RESUMES.test(words)
    ? 'resume'
    : undefined;
}
