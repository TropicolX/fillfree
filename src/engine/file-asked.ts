import { madeOf, WHETHER, WHOSE, word, wordsOf } from './label-words';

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
 * is told by any word for filling in, reading out or taking over, by the form's own name, or by
 * "automatically" (an "automatic confirmation" is of what's sent). Not by a word for completing
 * the application, which is what any resume is asked for: "pour compléter votre candidature".
 */
const COMPLETING =
  '(?!\\p{L}* (?:\\p{L}+ )?(?:candidature|dossier|solicitud|candidatura|inscrição|aplikacj|zgłoszeni))';
const SITE_READS_ELSEWHERE = new RegExp(
  [
    'automatis(?:ch|kt?)\\b|autom[aá]ti(?:quement|camente|cky)|automatycznie|automaattisesti',
    '(?<!an)erk(?:enn(?!tn)|ann)|formul(?:ar|är|ár|ář|air|ier)|\\bmodulo\\b|skj?ema|lomak',
    'import(?!an)\\p{L}+|autocomplet|analysier|analyser|anali[sz]ar|analizza',
    'aus(?:zu|ge)?füll|\\bfüll.*\\baus\\b|befüll|(?:aus|ein)(?:zu|ge)?lesen|über(?:nehm|nomm|trag)',
    `rempli|complét(er|ez)${COMPLETING}|extrai`,
    `rellen|completar${COMPLETING}|complet[ae] (?:\\p{L}+ ){1,2}(?:perfil|datos|dados|campos)`,
    'extra(?:er|e)\\b',
    'invull|ingevuld|in te vullen|\\bvul\\b.*\\bin\\b|uitle[sz]|over(?:nem|genom)',
    'preench',
    'compila(?!tion)|estra[eir]',
    'fyll|läs(a|er)? in\\b|\\bhämta',
    'udfyld|\\bfyld\\b|\\bhent',
    'täyt|täydennä',
    `wypełni|uzupełni${COMPLETING}`,
    'vypl[nň]',
  ].join('|'),
  'u',
);
/*
 * What's said of any box with the same words: that it must be filled in ("CV (skal udfyldes)"). A
 * part of a label says that where it has nothing else to say: a word for filling in, at most the
 * file's own name and what's beside them, and one of these. A word for having to or needing to, in
 * any order. A small word right before the filling in: "da compilare" is to be filled in, and
 * "compila da CV" is from the CV. Or the box itself, told to be filled in and from nothing:
 * "compila questo campo". One box: "moins de champs à remplir" isn't of this one. By language, only
 * the words the ones above match: filling in, having to, that small word, the box, and beside.
 */
const MUST_BE_FILLED = (
  [
    [
      'ausfüllen|auszufüllen|ausgefüllt',
      'bitte|unbedingt|pflicht|muss|müssen|musst|auszufüllen',
      '',
      'feld',
      'ist|sind|dieses|das|sie|du|werden|sein',
    ],
    [
      'rempli\\p{L}*|complét(?:er|ez)',
      'doit|doivent|devez|faut|obligatoirement|veuillez|merci',
      'à',
      'champ',
      'être|est|ce|le|de|champs|vous|il',
    ],
    [
      'rellen\\p{L}*|completar\\p{L}*',
      'favor|debe|debes|hay|tiene|tienes',
      'a|por',
      'campo',
      'se|es|que|este|el|de|usted',
    ],
    [
      'invullen|vul|vullen|ingevuld',
      'graag|gelieve|moet|moeten',
      'te',
      'veld',
      'is|het|in|worden|zijn|u',
    ],
    ['preench\\p{L}*', 'favor|deve|precisa', 'a|por', 'campo', 'é|ser|este|o|de|você'],
    ['compila\\p{L}*', 'deve|devi|va|prega|bisogna', 'da', 'campo', 'è|essere|questo|il|si|di'],
    [
      'i?fyll\\p{L}*',
      'måste|ska|skall|behöver|vänligen',
      '',
      'fält|fältet',
      'i|att|vara|detta|det|här|du|ni',
    ],
    [
      '(?:ut)?fyll\\p{L}*|udfyld\\p{L}*|fyld',
      'må|skal|vennligst|venligst|bedes',
      '',
      'felt|feltet',
      'ut|ud|å|at|være|dette|du',
    ],
    ['täyt\\p{L}*', 'täytettävä|pitää|täytyy|hyvä', '', 'kenttä', 'on|tämä|ole|ja|sinun'],
    [
      '(?:wypełni|uzupełni)\\p{L}*',
      'wymaga|należy|trzeba|musi|musisz|proszę|prosimy|obowiązkowe',
      'do',
      'pole',
      'być|jest|to|o',
    ],
    ['vypl[nň]\\p{L}*', 'nutno|nutné|třeba|musí|musíte|prosím', 'k', 'pole', 'být|toto'],
  ] as const
).map(([filling, having, to, box, beside]) => ({
  filling: word([filling]),
  having: word([having, WHETHER]),
  to: word([to]),
  box: word([box]),
  beside: word([having, WHETHER, to, box, beside, 'cv|résumé|curriculum|vitae', ...WHOSE]),
}));
const saysItMustBeFilled = (part: string): boolean => {
  // Less the file's own name, by any it's known by, and with the verb German takes apart put back:
  // "füllen Sie dieses Feld aus". An "aus" elsewhere is "from".
  const said = wordsOf(
    part
      .replace(COVER_LETTERS, ' ')
      .replace(RESUMES, ' ')
      .replace(/\bfüll(?:e|en)?\b(.*)\baus\s*$/u, 'ausfüllen$1'),
  );
  return MUST_BE_FILLED.some(
    ({ filling, having, to, box, beside }) =>
      madeOf(said, filling, beside) &&
      said.some(
        (each, at) =>
          having.test(each) ||
          (to.test(each) && filling.test(said[at + 1] ?? '')) ||
          (box.test(each) && !said.some((other) => to.test(other))),
      ),
  );
};
/** The parts of a label, each with what sets it apart: brackets, a colon, a dash between spaces. */
const PARTS = /([()[\]:;,.]|\s\p{Pd}\s)/u;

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
