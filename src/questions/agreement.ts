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
 * The employer's terms an agreement names, in each language: its privacy notice, its terms, or
 * what's done with the person's details. Each is the start of a word or words, as a pattern,
 * matched lowercased, so "privacyverklaring" and "personuppgifter" count.
 */
const TERMS: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'privacy',
    'polic(y|ies)',
    'notice',
    'terms',
    'conditions',
    'declaration',
    'gdpr',
    'personal (data|information|details)',
    'my (data|details|information|answers|application)',
    "(information|details) (i|i have|i['’]ve|provided|given|submitted)",
  ],
  de: ['datenschutz', 'richtlinie', 'hinweise', 'bedingungen', 'erklärung', 'dsgvo', 'angaben'],
  fr: ['confidentialité', 'politique', 'conditions', 'déclaration', 'rgpd', 'mes données'],
  es: ['privacidad', 'política', 'aviso', 'términos', 'condiciones', 'declaración', 'mis datos'],
  nl: [
    'privacy',
    'beleid',
    'voorwaarden',
    'verklaring',
    'avg',
    'mijn gegevens',
    'persoonsgegevens',
  ],
  pt: ['privacidade', 'política', 'aviso', 'termos', 'condições', 'declaração', 'meus dados'],
  it: ['privacy', 'informativa', 'politica', 'termini', 'condizioni', 'dichiarazione', 'miei dati'],
  sv: ['integritet', 'policy', 'villkor', 'personuppgift', 'gdpr', 'mina uppgifter'],
  no: ['personvern', 'retningslinje', 'vilkår', 'personopplysning', 'gdpr', 'mine opplysninger'],
  da: ['privatliv', 'politik', 'vilkår', 'persondata', 'personoplysning', 'mine oplysninger'],
};

/** Where a word starts: the start of the words, or anything but a letter. */
const BEFORE = '(^|[^\\p{L}])';
/** Every language's words at once: a form's box may be in any of them. */
const AGREE = new RegExp(`${BEFORE}(${Object.values(AGREES).flat().join('|')})($|[^\\p{L}])`, 'u');
const NAMES_TERMS = new RegExp(`${BEFORE}(${Object.values(TERMS).flat().join('|')})`, 'u');

/**
 * Whether a field is a lone box agreeing to the employer's terms: its words agree and name the
 * terms, so ticking it is all it asks, and a form is sent only with it ticked. One that agrees to
 * something else ("I confirm I hold a valid driving licence") says something of the person's.
 * Its words are its question and its hint, as a radio of one reads (`acknowledgement` in the page
 * reader). Only a lone box: a list or a yes or no asking whether they agree is a question.
 */
export function isAgreement({ kind, label, hint }: Pick<Field, 'kind' | 'label' | 'hint'>) {
  if (kind !== 'checkbox') return false;
  const words = `${label} ${hint}`.toLowerCase();
  return AGREE.test(words) && NAMES_TERMS.test(words);
}
