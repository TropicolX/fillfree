import type { Profile } from '../../profiles/profile';
import { valuesFor } from './fix-profile';

/**
 * The values fillfree can find none of and the person can add: their field, the label of the row
 * they join (so a field's own label isn't said twice), and their name.
 */
export const ADDABLE = [
  { field: 'contact.fullName', label: 'Contact', name: 'your name' },
  { field: 'contact.email', label: 'Contact', name: 'an email' },
  { field: 'contact.phone', label: 'Contact', name: 'a phone' },
  { field: 'contact.location', label: 'Contact', name: 'where you live' },
  { field: 'headline', label: 'Headline', name: 'a headline' },
  { field: 'summary', label: 'Summary', name: 'a summary' },
] as const;

/**
 * The lists the person can add to, where fillfree found none or, on the whole profile, one more:
 * the label of their row and what one entry is called.
 */
export const ADDABLE_LISTS = [
  { list: 'experience', label: 'Experience', name: 'a role' },
  { list: 'education', label: 'Education', name: 'a degree' },
  { list: 'projects', label: 'Projects', name: 'a project' },
  { list: 'certifications', label: 'Certifications', name: 'a certification' },
  { list: 'languages', label: 'Languages', name: 'a language' },
  { list: 'links', label: 'Links', name: 'a link' },
] as const;

/** One part of a profile fillfree found none of: its field, its row's label and its name. */
export interface MissingPart {
  field: string;
  label: string;
  name: string;
}

/** Every part a profile can have filled in: the values, the lists and its skills. */
export const PARTS = ADDABLE.length + ADDABLE_LISTS.length + 1;

/**
 * The parts of a profile with nothing in them, in the order the rows go: contact, headline,
 * summary, roles, degrees, skills, then the rest. An empty list's part names the list: its
 * entry's field is made when it's added, and the row knows its editor by the list.
 */
export function missingOf(profile: Profile): MissingPart[] {
  const lists = ADDABLE_LISTS.filter(({ list }) => profile[list].length === 0).map(
    ({ list, label, name }) => ({ field: list, label, name }),
  );
  const named = (field: string) => field === 'experience' || field === 'education';
  return [
    ...ADDABLE.filter(({ field }) =>
      Object.values(valuesFor(profile, field)).every((value) => value === ''),
    ),
    ...lists.filter(({ field }) => named(field)),
    ...(profile.skills.length === 0
      ? [{ field: 'skills.new', label: 'Skills', name: 'skills' }]
      : []),
    ...lists.filter(({ field }) => !named(field)),
  ];
}
