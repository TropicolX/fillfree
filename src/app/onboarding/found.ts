import type { Profile } from '../../profiles/profile';

/** Skills a resume's read card names before "and 2 more": what fits in its box. */
export const SKILLS_NAMED = 2;

/**
 * What a resume's read found, as a form would get it, for the resume step's card: their name, the
 * role they're in (or the first one the resume lists), and its first skills. Each is left out
 * where the resume gave none.
 */
export interface Found {
  name?: string;
  role?: string;
  skills: readonly string[];
  /** The skills found past those named. */
  more: number;
}

export function foundIn({ contact, experience, skills }: Profile): Found {
  const latest = experience.find(({ current }) => current) ?? experience[0];
  const role =
    latest === undefined
      ? undefined
      : [latest.title, latest.company].filter((part) => part !== '').join(', ');
  const name = contact.fullName;
  return {
    ...(name !== '' && { name }),
    ...(role !== undefined && role !== '' && { role }),
    skills: skills.slice(0, SKILLS_NAMED).map((skill) => skill.name),
    more: Math.max(skills.length - SKILLS_NAMED, 0),
  };
}

/** Whether the read found anything the card can show. */
export const foundAny = ({ name, role, skills }: Found) =>
  name !== undefined || role !== undefined || skills.length > 0;
