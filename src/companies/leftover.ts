import type { Fit } from '../engine/fit';
import type { Field, FieldKind } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import { workedAt } from './applying';
import type { CompanyHere } from './here';
import { companiesIn, leftoverIn } from './names';

/*
 * The check before an answer is sent (SPEC 4.14's company names: "code checks for leftover names
 * of other companies the person is applying to, unless the name is in their own work history").
 */

/** Whose names count: the companies they're applying to, and those they've worked at. */
export interface Theirs {
  applying: readonly string[];
  worked: readonly string[];
}

/** What an answer is checked against: whose names count, and the company it's for, if known. */
export interface Leftover extends Theirs {
  company?: CompanyHere;
}

/**
 * The other companies they're applying to that their words name, for this application: never
 * the one it's for, by any name it goes by, nor one they've worked at.
 */
export const leftoverOf = (words: string, { company, applying, worked }: Leftover): string[] =>
  leftoverIn(words, { company: company?.names ?? [], applying, worked });

/**
 * What a card says of an answer that names other companies they're applying to, which isn't put
 * in: which they are, and what to do. Nothing where it names none.
 */
export function leftoverSaid(names: readonly string[]): string | undefined {
  const [first, ...rest] = names;
  if (first === undefined) return undefined;
  const last = rest.at(-1);
  if (last === undefined) {
    return `This names ${first}, another company you’re applying to. Take the name out, or skip and answer on the page.`;
  }
  const named = [first, ...rest.slice(0, -1)].join(', ');
  return `This names ${named} and ${last}, other companies you’re applying to. Take the names out, or skip and answer on the page.`;
}

/** What an application's answers hold that a leftover check reads. */
interface Held {
  theirs?: Theirs | undefined;
  profile?: Pick<Profile, 'experience'> | undefined;
  company?: CompanyHere | undefined;
}

/** Every company they've worked at that's known: the profile in use's always, and every other read. */
export const workedFor = ({ theirs, profile }: Held): string[] =>
  companiesIn([...workedAt(profile === undefined ? [] : [profile], []), ...(theirs?.worked ?? [])]);

/**
 * What an application's answers are checked against: whose names count, with every company
 * they've worked at that's known (`workedFor`), and the company it's for. None where whose names
 * count aren't known, and nothing is checked.
 */
export function leftoverFor(held: Held): Leftover | undefined {
  const { theirs, company } = held;
  if (theirs === undefined) return undefined;
  return {
    applying: theirs.applying,
    worked: workedFor(held),
    ...(company === undefined ? {} : { company }),
  };
}

/** The kinds of field that take words of the person's own, which a leftover check reads. */
const OWN_WORDS: ReadonlySet<FieldKind> = new Set(['text', 'longText', 'editable']);

/**
 * The other companies they're applying to that a fit types into a field as words of theirs: never
 * a choice of the form's own, picked, searched for, or typed into a list that shows its choices
 * once opened, which is the form's to name.
 */
export function leftoverTyped(
  field: Pick<Field, 'kind'>,
  fitted: Fit,
  leftover: Leftover | undefined,
): string[] {
  if (leftover === undefined || !OWN_WORDS.has(field.kind)) return [];
  if (fitted.kind !== 'text' || fitted.search !== undefined) return [];
  return leftoverOf(fitted.text, leftover);
}
