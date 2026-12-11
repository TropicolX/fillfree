import type { Field } from '../page/snapshot/fields';
import type { Language } from './language';

/**
 * How a box agreeing to an employer's terms says so, in each language fillfree writes in: "I agree
 * to the privacy policy", "I have read and acknowledge the notice", "I certify the information is
 * true". Each is a word or words, as a pattern, matched lowercased and whole.
 */
const AGREES: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'agree[sd]?',
    'acknowledge[sd]?',
    'consents?',
    'certif(y|ies)',
    'confirms?',
    'accepts?',
    'understands?',
    'have read',
  ],
  de: ['einverstanden', 'akzeptiere', 'bestätige', 'stimme .*zu', 'willige .*ein', 'gelesen'],
  fr: ['accepte', 'consens', 'consentement', 'certifie', 'confirme', 'reconnais', 'ai lu'],
  es: ['acepto', 'consiento', 'consentimiento', 'certifico', 'confirmo', 'de acuerdo', 'he leído'],
  nl: ['akkoord', 'stem in', 'toestemming', 'bevestig', 'accepteer', 'gelezen'],
  pt: ['aceito', 'concordo', 'consinto', 'consentimento', 'certifico', 'confirmo', 'estou ciente'],
  it: ['accetto', 'acconsento', 'consenso', 'confermo', 'certifico', 'ho letto', 'presa visione'],
  sv: ['godkänner', 'samtycker', 'samtycke', 'bekräftar', 'intygar', 'accepterar', 'har läst'],
  no: ['godtar', 'samtykker', 'samtykke', 'bekrefter', 'aksepterer', 'har lest'],
  da: ['accepterer', 'samtykker', 'samtykke', 'bekræfter', 'har læst'],
};
/**
 * The employer's terms an agreement names, in each language: its privacy notice or policy, its
 * terms, or what's done with the person's details. Each is a whole word or words, as a pattern,
 * matched lowercased; a word that starts compounds ends in `\p{L}*`, so "privacyverklaring"
 * and "personuppgifter" count. Words a real answer uses too aren't here alone: "notice" ("my notice
 * period"), "conditions" ("the working conditions") or "my application".
 */
const TERMS: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'privacy',
    'polic(y|ies)',
    '(applicant|candidate|recruitment|data protection|fair processing) notice',
    'terms',
    'terms (and|&) conditions',
    'declaration',
    'gdpr',
    'personal (data|information|details)',
    'my (data|details|information|answers)',
    "(information|details) (i|i have|i['’]ve|provided|given|submitted)",
  ],
  de: ['datenschutz\\p{L}*', 'richtlinien?', 'bedingungen', 'dsgvo', '(meine[nr]? )?angaben'],
  fr: ['confidentialité', 'politique', 'conditions générales', 'rgpd', 'mes données'],
  es: ['privacidad', 'política', 'términos', 'declaración', 'mis datos'],
  nl: ['privacy\\p{L}*', 'beleid', 'voorwaarden', 'avg', 'mijn gegevens', 'persoonsgegevens'],
  pt: ['privacidade', 'política', 'termos', 'declaração', 'meus dados'],
  it: ['privacy', 'informativa', 'politica', 'termini', 'dichiarazione', 'miei dati'],
  sv: ['integritet\\p{L}*', 'policy\\p{L}*', 'villkor\\p{L}*', 'personuppgift\\p{L}*', 'gdpr'],
  no: ['personvern\\p{L}*', 'retningslinje\\p{L}*', 'vilkår\\p{L}*', 'personopplysning\\p{L}*'],
  da: [
    'privatliv\\p{L}*',
    'politik\\p{L}*',
    'vilkår\\p{L}*',
    'persondata',
    'personoplysning\\p{L}*',
  ],
};

/** Whole words of every language's at once: a form's box may be in any of them. */
const wholeWords = (words: Readonly<Record<Language, readonly string[]>>) =>
  new RegExp(`(^|[^\\p{L}])(${Object.values(words).flat().join('|')})($|[^\\p{L}])`, 'u');
const AGREE = wholeWords(AGREES);
const NAMES_TERMS = wholeWords(TERMS);

/**
 * Whether a field is a lone box agreeing to the employer's terms: its words agree and name the
 * terms, so ticking it is all it asks, and a form is sent only with it ticked. One that agrees to
 * something else ("I confirm I hold a valid driving licence") says something of the person's.
 * Where its label agrees, the label alone says which; the hint is read only where the label
 * doesn't, as a radio of one is asked by its question, its own words its hint (`acknowledgement`
 * in the page reader), and then the hint has to say both. Only a lone box: a list or a yes or no
 * asking whether they agree is a question.
 */
export function isAgreement({ kind, label, hint }: Pick<Field, 'kind' | 'label' | 'hint'>) {
  if (kind !== 'checkbox') return false;
  const said = AGREE.test(label.toLowerCase()) ? label : hint;
  const words = said.toLowerCase();
  return AGREE.test(words) && NAMES_TERMS.test(words);
}

/**
 * Whether a field's words agree to something, as a box or a question asking for an agreement
 * does: "I agree to the privacy policy", "I confirm I hold a valid driving licence", "Do you
 * consent to a check of your references?". Read in what it asks, or its group's question where it
 * has no words of its own; a lone box's hint too, as a radio of one keeps its own words there.
 */
export function agrees({
  kind,
  label,
  group,
  hint,
}: Pick<Field, 'kind' | 'label' | 'group' | 'hint'>) {
  if (AGREE.test((label || group).toLowerCase())) return true;
  return kind === 'checkbox' && AGREE.test(hint.toLowerCase());
}
