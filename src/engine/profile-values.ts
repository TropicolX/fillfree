import { countryOfState } from '../bank/states';
import type { Profile } from '../profiles/profile';
import type { ProfileTopic } from './classify';
import type { Place } from './place';

type Experience = Profile['experience'][number];
type Education = Profile['education'][number];

/**
 * What code fills a field with from the resume profile, with no model call (SPEC 2.3), and whether
 * it's sure. A value it isn't sure of is still offered, marked for the person to check before
 * anything is sent.
 */
export interface ProfileValue {
  value: string;
  sure: boolean;
  /** Where they are in its parts, when the value is a place in one line. */
  place?: Place;
  /**
   * The country a phone's calling code is for, where the profile says, to choose among a list's
   * options that share the code: the US and Canada are both +1.
   */
  dialFor?: string;
}

/** Words that start a surname: "van der Berg", "da Silva". */
const PARTICLES = new Set(
  'van von der den de del della da das do dos du la le di ten ter bin binti al el'.split(' '),
);

/**
 * A full name split for "first name" and "last name". Two words split for sure. With more, the
 * first is the first name, and the rest the last, from a surname's first word ("van") if there is
 * one; it isn't sure, since a middle name looks the same as a second surname.
 */
function nameParts(fullName: string): { first: string; last: string; sure: boolean } | undefined {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const [first, ...rest] = words;
  if (first === undefined) return undefined;
  if (rest.length <= 1) return { first, last: rest.join(''), sure: true };
  const particle = rest.findIndex((word) => PARTICLES.has(word.toLowerCase()));
  const from = particle === -1 ? 0 : particle;
  return {
    first: [first, ...rest.slice(0, from)].join(' '),
    last: rest.slice(from).join(' '),
    sure: false,
  };
}

/** A partial date's order: "2021-04" after "2021", and either after none. */
const dateOrder = (date: string | null) => date ?? '';

/** The latest of a list, by when it ended, or else started. */
export const latest = <T extends { start: string | null; end: string | null }>(
  items: readonly T[],
) =>
  [...items].sort((one, other) =>
    dateOrder(other.end ?? other.start).localeCompare(dateOrder(one.end ?? one.start)),
  )[0];

const value = (text: string, sure = true): ProfileValue | undefined =>
  text.trim() === '' ? undefined : { value: text.trim(), sure };

/**
 * The country they live in: the profile's own, or else the one its state, province or territory
 * is in, where the phone doesn't say otherwise ("Portland, OR" with a +1 phone is in the United
 * States), as onboarding reads it for where they can work. In the browser's English, as a list
 * of countries writes it: "United States", with no "the".
 */
function country({ location, phone }: Profile['contact']): ProfileValue | undefined {
  const own = value(location.country);
  if (own !== undefined) return own;
  const code = countryOfState(location.region, phone);
  return code === undefined
    ? undefined
    : value(new Intl.DisplayNames('en', { type: 'region' }).of(code) ?? '');
}

/**
 * The phone's country calling code as its number writes it ("+1 555 0100" is +1), with the
 * country it's for where the profile says (`country`). Nothing where the number doesn't write a
 * code set apart from the rest of it.
 */
function phoneCode(contact: Profile['contact']): ProfileValue | undefined {
  const code = /^\s*\(?\+\s?(\d{1,3})(?=[\s.)-])/.exec(contact.phone)?.[1];
  if (code === undefined) return undefined;
  const where = country(contact)?.value;
  return { value: `+${code}`, sure: true, ...(where === undefined ? {} : { dialFor: where }) };
}

/** A link of one kind, or else of the other, which is offered but not sure. */
function link(profile: Profile, kind: string, otherwise?: string): ProfileValue | undefined {
  const own = profile.links.find((each) => each.kind === kind);
  if (own !== undefined) return value(own.url);
  const other =
    otherwise === undefined ? undefined : profile.links.find((each) => each.kind === otherwise);
  return other === undefined ? undefined : value(other.url, false);
}

/**
 * A part of the role they're in now, if the profile marks one current, never their last one
 * otherwise; sure only when one is current, since two at once (a part-time job beside another)
 * leaves which one a form means to the person.
 */
function current(profile: Profile, pick: (role: Experience) => string): ProfileValue | undefined {
  const roles = profile.experience.filter((role) => role.current);
  const [role] = roles;
  return role === undefined ? undefined : value(pick(role), roles.length === 1);
}

/** The first and the last month a partial date could be: "2021" is any month of 2021. */
const monthsOf = (date: string): [string, string] =>
  /^\d{4}$/.test(date) ? [`${date}-01`, `${date}-12`] : [date.slice(0, 7), date.slice(0, 7)];

/**
 * A part of the role they're in now or, where they're in none, of the one they left last, for a
 * question that takes either ("current (or most recent) company"). Sure as `current` is, and for
 * the one left last only where it surely ended after every other: a job that ended in "2021" may
 * have ended after one that ended in April 2021, and one with no end may have ended after any.
 */
function latestRole(
  profile: Profile,
  pick: (role: Experience) => string,
): ProfileValue | undefined {
  if (profile.experience.some((role) => role.current)) return current(profile, pick);
  const role = latest(profile.experience);
  if (role === undefined) return undefined;
  const { end } = role;
  const sure =
    end !== null &&
    profile.experience.every(
      (other) =>
        other === role || (other.end !== null && monthsOf(other.end)[1] < monthsOf(end)[0]),
    );
  return value(pick(role), sure);
}

/** Their latest education; sure only when it's their only one. */
function education(profile: Profile, pick: (entry: Education) => string): ProfileValue | undefined {
  const entry = latest(profile.education);
  return entry === undefined ? undefined : value(pick(entry), profile.education.length === 1);
}

/**
 * Where they are, for a form that asks it in one line: the city, the region and the country the
 * profile has, a name said once where a city's region shares it ("Malmö, Malmö"). Without a city
 * it's only roughly where, so it isn't sure.
 */
function place(location: Profile['contact']['location']): ProfileValue | undefined {
  const parts = [location.city, location.region, location.country]
    .map((part) => part.trim())
    .filter(
      (part, index, all) => part !== '' && part.toLowerCase() !== all[index - 1]?.toLowerCase(),
    );
  const line = value(parts.join(', '), location.city.trim() !== '');
  const { city, region, country } = location;
  return line === undefined ? undefined : { ...line, place: { city, region, country } };
}

/**
 * The profile's value for what a field asks, when it has one: a name, a way to reach them, where
 * they live, a link, their current role, their latest education. A street address isn't in the
 * profile, and files are uploads, so neither is one.
 */
export function profileValue(topic: ProfileTopic, profile: Profile): ProfileValue | undefined {
  const { contact } = profile;
  switch (topic) {
    case 'full-name':
      return value(contact.fullName);
    case 'first-name': {
      const parts = nameParts(contact.fullName);
      return parts === undefined ? undefined : value(parts.first, parts.sure);
    }
    case 'last-name': {
      const parts = nameParts(contact.fullName);
      return parts === undefined ? undefined : value(parts.last, parts.sure);
    }
    case 'email':
      return value(contact.email);
    case 'phone':
      return value(contact.phone);
    case 'phone-code':
      return phoneCode(contact);
    case 'location':
      return place(contact.location);
    case 'city': {
      // Its parts go with it, as a place's do: a list of places ("Location (City)" on
      // Greenhouse) offers the town with its region and country, and is picked from by them.
      const town = value(contact.location.city);
      const { city, region, country } = contact.location;
      return town === undefined ? undefined : { ...town, place: { city, region, country } };
    }
    case 'region':
      return value(contact.location.region);
    case 'country':
      return country(contact);
    case 'postal-code':
      return value(contact.location.postalCode);
    case 'linkedin':
      return link(profile, 'linkedin');
    case 'github':
      return link(profile, 'github');
    case 'portfolio':
      return link(profile, 'portfolio', 'website');
    case 'website':
      return link(profile, 'website', 'portfolio');
    case 'current-company':
      return current(profile, (role) => role.company);
    case 'current-title':
      return current(profile, (role) => role.title);
    case 'latest-company':
      return latestRole(profile, (role) => role.company);
    case 'latest-title':
      return latestRole(profile, (role) => role.title);
    case 'school':
      return education(profile, (entry) => entry.institution);
    case 'degree':
      return education(profile, (entry) => entry.degree);
    case 'field-of-study':
      return education(profile, (entry) => entry.field);
    case 'graduation-date':
      return education(profile, (entry) => entry.end ?? '');
    // A job or a school in a numbered group is the plan's, from the entry its group names.
    case 'work-history':
    case 'education-history':
    case 'address':
    case 'resume':
    case 'cover-letter':
      return undefined;
  }
}
