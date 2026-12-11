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
/** Every language's words at once: a form's box may be in any of them. */
const AGREE = new RegExp(
  `(^|[^\\p{L}])(${Object.values(AGREES).flat().join('|')})($|[^\\p{L}])`,
  'u',
);

/**
 * Whether a field is a lone box agreeing to the employer's terms: ticking it is all it asks, and
 * a form is sent only with it ticked. Its words are its question and its hint, as a radio of one
 * reads (`acknowledgement` in the page reader). Only a lone box: a list or a yes or no asking
 * whether they agree to something is a question like any other.
 */
export function isAgreement({ kind, label, hint }: Pick<Field, 'kind' | 'label' | 'hint'>) {
  if (kind !== 'checkbox') return false;
  return AGREE.test(`${label} ${hint}`.toLowerCase());
}
