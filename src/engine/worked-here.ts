import type { CompanyHere } from '../companies/here';
import { namedIn } from '../companies/names';
import type { Field } from '../page/snapshot/fields';
import { fitYesNo, type Fit } from './fit';

/*
 * Whether they've worked at the company they're applying to, now or before ("Have you ever
 * worked for Harbour Ferries?"), answered in code from the companies on their resumes. The
 * classifier reads the question's shape (`worked-here`); whether it's this company it asks about
 * is checked here, as "a government agency" is asked about the same way.
 */

/** Words that make a question wider than a resume shows: a company's subsidiaries, or one bought. */
const WIDER =
  /\b(subsidiar(y|ies)|affiliates?|affiliated|acquired|entity|entities|business units?|parent company|group compan(y|ies))\b/;

/** "Have you worked for us before?": the company asking, by no name. */
const US = /\b(for|at|by|with) us\b|\b(our|this) (company|organi[sz]ation)\b/;

/** The answer to the question, or why there's none (`missing`, `no-fit`) or it's not this one. */
export type WorkedHere = { fit: Fit } | { left: 'missing' | 'no-fit' } | { notHere: true };

/**
 * Whether they've worked at the company a question names: a yes where a company on their resumes
 * is it, or is named after it ("Harbour Ferries Freight" for Harbour Ferries), else a no. A
 * question that doesn't name the company this application is for is `notHere`, and one with no
 * resume to go by, or whose choices don't say a yes or a no once each, is left to them. A no to a
 * question that takes in the company's subsidiaries, or companies it bought, isn't sure: their
 * resume may name one by its own name.
 */
export function workedHere(
  field: Field,
  company: CompanyHere | undefined,
  worked: readonly string[] | undefined,
): WorkedHere {
  const words = [field.label, field.group].filter(Boolean).join(' ');
  const names = company?.names ?? [];
  if (!US.test(words.toLowerCase()) && namedIn(words, names).length === 0) return { notHere: true };
  if (worked === undefined || worked.length === 0) return { left: 'missing' };
  const there = worked.some(
    (each) =>
      namedIn(each, names).length > 0 || names.some((name) => namedIn(name, [each]).length > 0),
  );
  const fitted = fitYesNo(field, there);
  if (fitted === undefined) return { left: 'no-fit' };
  return { fit: { ...fitted, sure: fitted.sure && (there || !WIDER.test(words.toLowerCase())) } };
}
