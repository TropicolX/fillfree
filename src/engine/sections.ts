import type { ProfileTopic, Topic } from './classify';
import type { Step } from './plan';

/** A form's sections, as the side panel's steps name them. */
export type Section = 'Contact details' | 'Experience' | 'Documents' | 'Questions';

/**
 * Each profile topic's section. Every one is named, so a topic added to the classifier doesn't
 * build until it has a section here.
 */
const SECTION_OF: Record<ProfileTopic, Section> = {
  'first-name': 'Contact details',
  'last-name': 'Contact details',
  'full-name': 'Contact details',
  email: 'Contact details',
  phone: 'Contact details',
  'phone-code': 'Contact details',
  location: 'Contact details',
  city: 'Contact details',
  region: 'Contact details',
  country: 'Contact details',
  'postal-code': 'Contact details',
  address: 'Contact details',
  linkedin: 'Contact details',
  github: 'Contact details',
  portfolio: 'Contact details',
  website: 'Contact details',
  'current-company': 'Experience',
  'current-title': 'Experience',
  'latest-company': 'Experience',
  'latest-title': 'Experience',
  school: 'Experience',
  degree: 'Experience',
  'field-of-study': 'Experience',
  'graduation-date': 'Experience',
  'work-history': 'Experience',
  'education-history': 'Experience',
  resume: 'Documents',
  'cover-letter': 'Documents',
};

const ORDER: readonly Section[] = ['Contact details', 'Experience', 'Documents', 'Questions'];

/** The section a field belongs to by its topic; whatever isn't about the person's details is a question. */
export const sectionOf = (topic: Topic): Section =>
  topic in SECTION_OF ? SECTION_OF[topic as ProfileTopic] : 'Questions';

/** Where a run is: not started, filling, or over (finished or stopped). */
export type RunPhase = 'ready' | 'filling' | 'over';

/**
 * The side panel's steps for a form as it stands, planned again as it fills: the form's sections in
 * order, each done once nothing in it is left to fill. While filling, the current one is the first
 * with a field code will fill; once over, the first with anything left, which is the person's. A
 * run not started has none current.
 */
export function sectionsOf(
  steps: readonly Step[],
  phase: RunPhase,
): { label: Section; state: 'done' | 'current' | 'upcoming' }[] {
  const present = ORDER.filter((section) =>
    steps.some((step) => sectionOf(step.topic) === section),
  );
  const left = (section: Section, by?: Step['by']) =>
    steps.some(
      (step) =>
        sectionOf(step.topic) === section &&
        step.by !== 'nobody' &&
        (by === undefined || step.by === by),
    );
  const current =
    phase === 'ready'
      ? undefined
      : present.find((section) => left(section, phase === 'filling' ? 'code' : undefined));
  return present.map((label) => ({
    label,
    state: !left(label) ? 'done' : label === current ? 'current' : 'upcoming',
  }));
}
