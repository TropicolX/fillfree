import { seenText } from '../snapshot/text';

/*
 * A site that asks for the person's jobs and schools one at a time: its "Add" opens the fields of
 * one, and once those are answered the site's own button puts it away as a line under the others.
 * So the page only ever shows the fields of one job, with nothing to say which, and the ones that
 * are in are words and no fields. A site at a time, by names measured on the real page.
 */
interface Known {
  /** The site's hostnames. */
  hosts: readonly string[];
  /** Each part of the form that takes them, by what fillfree calls its groups. */
  sections: readonly (readonly [name: string, section: string])[];
  /** What holds the fields of the one that's open. */
  editor: string;
  /** One that's in already. */
  line: string;
  /** A part of that one, whose `data-ui` says which: "title", "field_of_study". */
  part: string;
  /** The button that puts away the one that's open, and the one on a line that takes it out. */
  save: string;
  remove: string;
}

const KNOWN: readonly Known[] = [
  // Workable's "Experience" and "Education". The one open is in a list item of its own, on top of
  // those that are in, and one opened again to change it has no line until it's put away.
  {
    hosts: ['apply.workable.com'],
    sections: [
      ['Experience', '[data-ui="experience"]'],
      ['Education', '[data-ui="education"]'],
    ],
    editor: '[data-ui="editor"]',
    line: '[data-ui="group"]',
    part: 'dd[data-ui]',
    save: '[data-ui="save-section"]',
    remove: '[data-ui="remove-section"]',
  },
];

/** A job or a school a form has in already, as the parts its line says, each by the site's name. */
export type EntryLine = { label: string; value: string }[];

/** Whether two lines say the same. */
export const sameLine = (one: EntryLine, other: EntryLine): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/** A part of a site's form that takes jobs or schools one at a time, as it stands when asked. */
export interface Section {
  /** What it takes, as fillfree calls its groups. */
  name: string;
  /** Those that are in already, from the top. */
  lines: () => EntryLine[];
  /** What holds the fields of the one that's open, where one is. */
  editor: () => Element | null;
  /** The button that puts that one away, under the others. */
  save: () => Element | null;
  /** What shows the one at a place among the lines, and the button that takes it out. */
  shown: (at: number) => Element | undefined;
  remove: (at: number) => Element | null;
}

function sectionIn(known: Known, name: string, around: Element): Section {
  const lines = () => [...around.querySelectorAll(known.line)];
  const editor = () => around.querySelector(known.editor);
  return {
    name,
    lines: () =>
      lines().map((line) =>
        [...line.querySelectorAll(known.part)].map((part) => ({
          label: part.getAttribute('data-ui') ?? '',
          value: seenText(part),
        })),
      ),
    editor,
    save: () => editor()?.querySelector(known.save) ?? null,
    shown: (at) => lines()[at],
    remove: (at) => lines()[at]?.querySelector(known.remove) ?? null,
  };
}

const knownAt = (host: string) => KNOWN.find((each) => each.hosts.includes(host));

/** The part of a form an element is in, where it takes jobs or schools one at a time. */
export function sectionAround(
  element: Element,
  host = element.ownerDocument.location.hostname,
): Section | undefined {
  const known = knownAt(host);
  for (const [name, section] of known?.sections ?? []) {
    const around = element.closest(section);
    if (known !== undefined && around !== null) return sectionIn(known, name, around);
  }
  return undefined;
}

/** The part of a page's form that takes these one at a time, by fillfree's name for it. */
export function sectionNamed(
  page: Document,
  name: string,
  host = page.location.hostname,
): Section | undefined {
  const known = knownAt(host);
  const [, section] = known?.sections.find(([each]) => each === name) ?? [];
  const around = section === undefined ? null : page.querySelector(section);
  return known === undefined || around === null ? undefined : sectionIn(known, name, around);
}

/**
 * The jobs or schools that are in already, in the part of the form a button adds to: nothing for a
 * button of any other form, where each keeps its fields.
 */
export const linesBeside = (
  button: Element,
  host = button.ownerDocument.location.hostname,
): EntryLine[] | undefined => sectionAround(button, host)?.lines();

/** How many jobs and schools a page's form has in already, where it takes them one at a time. */
export function linesOn(root: Document | Element, host: string): number {
  const known = KNOWN.find((each) => each.hosts.includes(host));
  const counts = known?.sections.map(
    ([, section]) => root.querySelectorAll(`${section} ${known.line}`).length,
  );
  return (counts ?? []).reduce((all, each) => all + each, 0);
}

/**
 * What a field of the job or school that's open is part of: a group with a number, as a form that
 * shows them all has ("Experience 2", after one that's in), and the ones that are in. Nothing for
 * any other field.
 */
export function entryAround(
  control: Element,
  host = control.ownerDocument.location.hostname,
): { group: string; lines: EntryLine[] } | undefined {
  const section = sectionAround(control, host);
  if (section?.editor()?.contains(control) !== true) return undefined;
  const lines = section.lines();
  return { group: `${section.name} ${String(lines.length + 1)}`, lines };
}
