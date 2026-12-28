import { plain } from '../engine/fit';
import { LEGAL_FORMS } from './match';

/*
 * A company's name as a search asks for it (DESIGN 7, "A company by its name"). It's looser than
 * `companyKey`, whose keys are kept: it's read again each time, so it can know more legal forms,
 * and a name in plain letters.
 */

/** Legal forms beside those `companyKey` leaves out. */
const MORE_FORMS = [
  ...['kg', 'kgaa', 'ohg', 'ug', 'mbh', 'gesmbh', 'eg', 'ev', 'oyj', 'bvba', 'kft', 'ood', 'eood'],
  ...['sl', 'slu', 'sau', 'sro', 'doo', 'ltda', 'lda', 'pvt', 'private', 'sdn', 'bhd', 'ulc'],
  ...['pllc', 'sp z oo', 'sp z o o', 'sa de cv', 's a de c v'],
];
const FORMS = [...LEGAL_FORMS, ...MORE_FORMS];

/**
 * Those a name ends with, as `plain` has it, and the "and" of "& Co.". One may be written a letter
 * at a time, "B.V." or "A/S", but not after another letter: "U.S.A." doesn't end with "S.A.".
 */
const AT_THE_END = new RegExp(
  `(?: (?:and|${FORMS.join('|')})|` +
    `(?<=(?:^|\\S)\\S) (?:${FORMS.map((form) => form.replace(/\B/g, ' ')).join('|')}))+$`,
  'u',
);

/**
 * A company's name as it's asked for: without its legal form, and in plain letters, as the search's
 * words are, so "Orsted" is "Ørsted A/S".
 */
export const companyAsked = (company: string): string =>
  plain(company.replaceAll('&', ' and ')).replace(AT_THE_END, '');
