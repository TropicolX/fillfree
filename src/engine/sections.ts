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

/**
 * Where a run is: not started, filling, stopped part way (by the person, or failing), or finished:
 * done all it can, what's left the person's.
 */
export type RunPhase = 'ready' | 'filling' | 'stopped' | 'finished';

/**
 * The side panel's steps for a form as it stands, planned again as it fills: the form's sections in
 * order, each done once nothing in it is left to fill. While filling, the current one is the first
 * with a field code will fill, unless the field in hand is known, given as `asking`: its section
 * is. Otherwise a card asking about a field makes its section current;
 * with none, once a run has done all it can, the first with a field the form needs is, and none
 * where only optional ones are left; once stopped, the first with anything left; and a run not
 * started has none current.
 * Each says its fields as shares of them, 0 to 1: `done`, those with nothing left to do (filled,
 * answered or locked), and `ready`, those left that a run will fill, given as `fills`, their IDs on
 * the page. And `left`, how many of its fields are still to do, `needed` of them those the form
 * marks as required, and `theirs`, those left that no run will fill, the person's, with
 * `theirsShare` their share. And `fields`, how many it has.
 */
export function sectionsOf(
  steps: readonly Step[],
  phase: RunPhase,
  asking?: Topic,
  fills: ReadonlySet<string> = new Set(),
): {
  label: Section;
  state: 'done' | 'current' | 'upcoming';
  done: number;
  ready: number;
  left: number;
  needed: number;
  theirs: number;
  theirsShare: number;
  fields: number;
}[] {
  const present = ORDER.filter((section) =>
    steps.some((step) => sectionOf(step.topic) === section),
  );
  const its = (section: Section) => steps.filter((step) => sectionOf(step.topic) === section);
  const share = (section: Section, counts: (step: Step) => boolean) =>
    its(section).filter(counts).length / its(section).length;
  const left = (section: Section, by?: Step['by']) =>
    steps.some(
      (step) =>
        sectionOf(step.topic) === section &&
        step.by !== 'nobody' &&
        (by === undefined || step.by === by),
    );
  // Once a run has done all it can, what's left is the person's, and only a field the form needs
  // marks a section current: with only optional ones left, the form is ready to send. A stopped
  // run marks the first with anything left, where it stopped.
  const needs = (section: Section) =>
    its(section).some((step) => step.by !== 'nobody' && step.field.required);
  const current =
    asking !== undefined
      ? sectionOf(asking)
      : phase === 'filling'
        ? present.find((section) => left(section, 'code'))
        : phase === 'finished'
          ? present.find(needs)
          : phase === 'stopped'
            ? present.find((section) => left(section))
            : undefined;
  const isTheirs = (step: Step) => step.by !== 'nobody' && !fills.has(step.field.id);
  // The section a card asks in is current, though its field was answered before: the person is
  // changing it.
  return present.map((label) => ({
    label,
    state: label === current ? 'current' : !left(label) ? 'done' : 'upcoming',
    done: share(label, (step) => step.by === 'nobody'),
    ready: share(label, (step) => step.by !== 'nobody' && fills.has(step.field.id)),
    left: its(label).filter((step) => step.by !== 'nobody').length,
    needed: its(label).filter((step) => step.by !== 'nobody' && step.field.required).length,
    theirs: its(label).filter((step) => isTheirs(step)).length,
    theirsShare: share(label, isTheirs),
    fields: its(label).length,
  }));
}
