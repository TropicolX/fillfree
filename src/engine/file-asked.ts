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
  if (SITE_READS_IT.test(words) || SITE_READS_ELSEWHERE.test(words)) return 'unknown';
  if (/\bcover letter\b/.test(words) || COVER_LETTERS.test(words)) return 'cover-letter';
  // Letters past ASCII count as letters, so "résumé" is a word of its own.
  return /(?<![\p{L}\p{N}])(resume|résumé|cv|curriculum vitae)(?![\p{L}\p{N}])/u.test(words) ||
    RESUMES.test(words)
    ? 'resume'
    : undefined;
}
