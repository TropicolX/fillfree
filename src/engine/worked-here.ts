import type { CompanyHere } from '../companies/here';
import { namedIn, sameCompany } from '../companies/names';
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

/** A question about now alone: "Do you currently work for…", with no "or have you ever". */
const NOW = /\b(currently|presently|at present|right now)\b/;

/** Words that ask about before as well: "Are you currently, or have you ever, worked for…". */
const EVER = /\b(ever|previously|before|in the past|formerly|former|prior|past)\b/;

/** "Have you worked for us before?": the company asking, by no name. */
const US = /\b(for|at|by|with) us\b|\b(our|this) (company|organi[sz]ation)\b/;

/** The companies they've worked at: on every resume of theirs, and those they're at now. */
export interface Worked {
  ever: readonly string[];
  /** The jobs they're in on the resume in use, where one is in use. */
  now?: readonly string[];
}

/** The answer to the question, or why there's none (`missing`, `no-fit`) or it's not this one. */
export type WorkedHere = { fit: Fit } | { left: 'missing' | 'no-fit' } | { notHere: true };

/**
 * Whether they've worked at the company a question names: a yes where a company on their resumes
 * is it, else a no. One that asks about now alone ("Do you currently work for…") goes by the jobs
 * they're in. A company whose name only holds this one's, or is held in it ("Harbour Ferries
 * Freight", or "Harbour" for Harbour Ferries), may be it or another, so its yes isn't sure. A
 * question that doesn't name the company this application is for is `notHere`, and one with no
 * resume to go by, or whose choices don't say a yes or a no once each, is left to them. A no to a
 * question that takes in the company's subsidiaries, or companies it bought, isn't sure either:
 * their resume may name one by its own name.
 */
export function workedHere(
  field: Field,
  company: CompanyHere | undefined,
  worked: Worked | undefined,
): WorkedHere {
  const words = [field.label, field.group].filter(Boolean).join(' ');
  const lower = words.toLowerCase();
  const names = company?.names ?? [];
  if (!US.test(lower) && namedIn(words, names).length === 0) return { notHere: true };
  if (worked === undefined || worked.ever.length === 0) return { left: 'missing' };
  const asked = NOW.test(lower) && !EVER.test(lower) ? worked.now : worked.ever;
  if (asked === undefined) return { left: 'missing' };
  const same = asked.some((each) => names.some((name) => sameCompany(each, name)));
  const there =
    same ||
    asked.some(
      (each) =>
        namedIn(each, names).length > 0 || names.some((name) => namedIn(name, [each]).length > 0),
    );
  const fitted = fitYesNo(field, there);
  if (fitted === undefined) return { left: 'no-fit' };
  return { fit: { ...fitted, sure: fitted.sure && (there ? same : !WIDER.test(lower)) } };
}
