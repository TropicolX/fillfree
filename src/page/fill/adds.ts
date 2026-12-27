import { linesBeside, type EntryLine } from '../sites/entries';
import { snapshotOf } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import { rendered } from '../snapshot/rendered';
import { shown } from '../snapshot/shown';
import { seenText } from '../snapshot/text';
import { locked, type FillResult } from './basics';

/*
 * A form's own buttons that add a group of questions to it: "Add Work Experience", "Add another",
 * "+ Add" under an "Education" heading. Workday enters each job and school this way, by the
 * public descriptions its stand-in is built from. Read with the section each adds to, and pressed
 * only in a run the person started, to make room for a job or a school their profile holds.
 */

/** A button that adds a group of questions, and the words for what it adds. */
export interface AddButton {
  id: string;
  /** What it adds, in the form's words: the rest of its own name, or the heading it's under. */
  section: string;
  /** Those that are in already, where the form takes them one at a time (`linesBeside`). */
  lines?: EntryLine[];
}

/** Words that start a button's name when it adds a group: "Add", "+ Add", "Add another". */
const ADDS = /^\+?\s*add\b\s*(?:(?:another|a|an|new|more)\b\s*)?/i;
/** Where a button changes what's shown, and adds nothing to the form. */
const NOT_THE_FORM = '[role="toolbar"], [role="menubar"], [role="menu"], [role="tablist"], nav';
const HEADINGS = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"]';
/** How long a press is given to show its new questions, in milliseconds. */
const ADD_WAIT = 1_000;

const words = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A button's name as a person using a screen reader hears it: its label, or its own words. */
export function nameOf(button: Element): string {
  const label = button.getAttribute('aria-label');
  if (label !== null && words(label) !== '') return words(label);
  const root = button.getRootNode();
  const named = (button.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) =>
      id !== '' && (root instanceof Document || root instanceof ShadowRoot)
        ? root.getElementById(id)
        : null,
    )
    .map((element) => (element === null ? '' : seenText(element)))
    .join(' ');
  return words(named) || words(seenText(button));
}

/**
 * The nearest heading before a button, in the section around it: not one of a group it added
 * before ("Work Experience 2"), which names that group, not the section.
 */
function headingBefore(button: Element): string {
  const ours = (heading: Element) => {
    const group = heading.closest('fieldset, [role="group"]');
    return group === null || group.contains(button);
  };
  for (let at = button.parentElement; at !== null; at = at.parentElement) {
    const before = [...at.querySelectorAll(HEADINGS)].filter(
      (heading) =>
        ours(heading) &&
        (heading.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
    const last = before.at(-1);
    if (last !== undefined) return words(seenText(last));
  }
  return '';
}

const isButton = (element: Element) =>
  element instanceof HTMLButtonElement || element.getAttribute('role') === 'button';

/**
 * Whether pressing an element would send its form or leave the page: it, or anything around it
 * that a click bubbles up to, is a button that submits a form (one in a form with no `type`
 * does), an input that does, or a link with somewhere to go. fillfree never sends a form, so no
 * such element is an add button, whatever it's called.
 */
export function sendsOrLeaves(element: Element): boolean {
  const sender = element.closest('button, input[type="submit"], input[type="image"]');
  return (
    (sender instanceof HTMLButtonElement && sender.type === 'submit' && sender.form !== null) ||
    (sender instanceof HTMLInputElement && sender.form !== null) ||
    element.closest('a[href]') !== null
  );
}

/** The buttons under `root` that add a group of questions, as a person sees them, in order. */
export function addsOf(root: Document | Element, ids: ElementIds): AddButton[] {
  const start = root instanceof Document ? root.documentElement : root;
  return [...rendered(start)]
    .filter(
      (element) =>
        isButton(element) && !sendsOrLeaves(element) && element.closest(NOT_THE_FORM) === null,
    )
    .filter((button) => shown(button) && !locked(button))
    .flatMap((button) => {
      const name = nameOf(button);
      const adds = ADDS.exec(name);
      if (adds === null) return [];
      const section = words(name.slice(adds[0].length)) || headingBefore(button);
      const lines = linesBeside(button);
      return [{ id: ids.idOf(button), section, ...(lines === undefined ? {} : { lines }) }];
    });
}

/**
 * Presses one of a form's add buttons, named by the ID `addsOf` gave it, and waits for its new
 * questions. Done, with what it adds, once the form asks more than it did; refused when the
 * press brings nothing. Only a button that is still one of the form's add buttons is pressed.
 */
export async function pressAdd(
  root: Document | Element,
  id: string,
  ids: ElementIds,
): Promise<FillResult> {
  const add = addsOf(root, ids).find((each) => each.id === id);
  const button = ids.elementOf(id);
  if (add === undefined || !(button instanceof HTMLElement)) return { done: false, why: 'gone' };
  const before = snapshotOf(root, ids).length;
  button.click();
  const until = Date.now() + ADD_WAIT;
  while (Date.now() < until) {
    if (snapshotOf(root, ids).length > before) return { done: true, value: add.section };
    await new Promise((later) => setTimeout(later, 25));
  }
  return { done: false, why: 'refused' };
}
