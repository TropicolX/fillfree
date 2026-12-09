import { isSitesOwn } from '../sites/own';
import type { ElementIds } from './ids';
import { rendered } from './rendered';
import { shown } from './shown';

/** A control on the page, with the ID the engine and the agent call it by. */
export interface Control {
  id: string;
  element: Element;
}

/** Inputs that hold an answer; a button or a hidden value doesn't. */
const NOT_ANSWERS = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
/** Roles a custom control takes in place of a native one. */
const ROLES = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'checkbox',
  'radio',
  'switch',
  'spinbutton',
  'slider',
]);

/** Where a button that says it's pressed changes what's shown, and answers nothing. */
const NOT_A_QUESTION = '[role="toolbar"], [role="menubar"], [role="menu"], [role="tablist"]';

/** A button that says whether it's pressed and has words to say what pressing it answers. */
const saysPressed = (element: Element) =>
  element instanceof HTMLButtonElement &&
  element.hasAttribute('aria-pressed') &&
  element.textContent.trim() !== '';

/**
 * The buttons a question is answered with, when it's asked as buttons: this one and the others
 * beside it that say whether they're pressed, as Ashby asks a yes or no. None for a button
 * alone, which switches something on the page, or one in a toolbar, a menu or a row of tabs.
 */
export function answerButtons(element: Element): Element[] {
  if (!saysPressed(element) || element.closest(NOT_A_QUESTION) !== null) return [];
  const beside = [...(element.parentElement?.children ?? [])].filter(saysPressed);
  return beside.length > 1 ? beside : [];
}

/**
 * A list asked as a button: it shows its choice, and opens its choices in a list box, as
 * Workday's lists do by the public descriptions its stand-in is built from (not measured). Not
 * one in a toolbar, a menu or a row of tabs, which changes what's shown.
 */
export const isListButton = (element: Element): boolean =>
  (element instanceof HTMLButtonElement || element.getAttribute('role') === 'button') &&
  element.getAttribute('aria-haspopup') === 'listbox' &&
  element.closest(NOT_A_QUESTION) === null;

/** Whether an element holds an answer a person gives: a field, a box to tick, a list to pick from. */
export function isControl(element: Element): boolean {
  if (element instanceof HTMLInputElement) return !NOT_ANSWERS.has(element.type);
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (ROLES.has(element.getAttribute('role') ?? '') || isListButton(element)) return true;
  if (answerButtons(element).length > 0) return true;
  // An editable area, counted once at its top, not for each paragraph in it.
  return (
    element instanceof HTMLElement &&
    element.isContentEditable &&
    !(element.parentElement?.isContentEditable ?? false)
  );
}

/**
 * The controls a person can see under `root`, in the order they see them, each with its ID. A
 * control inside another, such as the text field of a combo box built around it, is part of that
 * one, and one that is the site's own tool is no question (sites/own.ts). Reading writes nothing
 * to the page.
 */
export function controlsOf(root: Document | Element, ids: ElementIds): Control[] {
  const start = root instanceof Document ? root.documentElement : root;
  const found = [...rendered(start)].filter(isControl);
  const all = new Set(found);
  const insideAnother = (element: Element) => {
    for (let at = element.parentElement; at !== null; at = at.parentElement) {
      if (all.has(at)) return true;
    }
    return false;
  };
  return found
    .filter((element) => !insideAnother(element) && shown(element) && !isSitesOwn(element))
    .map((element) => ({ id: ids.idOf(element), element }));
}
