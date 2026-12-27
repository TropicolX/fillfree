/*
 * What every fill shares: what came of it, a value set and told to the page as typing does, a
 * field left as a person leaves it, a field the person couldn't change either, and how long a
 * page may take to show a choice.
 */

import { isPickOnly } from '../snapshot/controls';

/**
 * What happened to one fill: put in, with what the field holds now, or why not. It's gone from the
 * page, locked, holding something already ("filled"), refused by the page, or of a kind fillfree
 * can't fill yet. `other` says a school's list didn't have the school, and its choice for one it
 * doesn't have was taken.
 */
export type FillResult =
  | { done: true; value: string; other?: true }
  | { done: false; why: 'gone' | 'locked' | 'filled' | 'refused' | 'not-yet' };

/**
 * Sets a field's value through its prototype's own setter, as typing does, so a framework that
 * keeps its own copy of the value (React does) sees a change rather than its own value back.
 */
export function setValue(element: Element, value: string) {
  Reflect.set(Object.getPrototypeOf(element) as object, 'value', value, element);
}

/** Tells the page a field changed, as typing or choosing does. */
export function announce(element: Element) {
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Puts words into a text field, or takes them out with none, and tells the page. A box that writes
 * its own shape round what's typed, as each of Workable's dates does, listens for the key going
 * down and gives back what it had to a change with none. So where a field still holds what it held
 * before, a key goes down in it and the words are put in once more. One that holds others by then
 * took them, and may have written them its own way, as a phone's mask does.
 */
export function putWords(field: HTMLInputElement | HTMLTextAreaElement, words: string) {
  const held = field.value;
  const put = () => {
    setValue(field, words);
    announce(field);
  };
  put();
  if (field.value === words || field.value !== held) return;
  const key = words === '' ? 'Backspace' : words.charAt(0);
  field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  put();
}

/**
 * Takes focus off a field as a person's leaving it does, and makes sure the page hears it. In a
 * tab that isn't the focused window, as when the person pressed Fill in the side panel, the browser
 * moves focus without a blur event, so a list that shuts when its field is left (react-select's do)
 * would stay open over the form. Where no blur came, the page is sent the two a leave fires.
 */
export function leave(field: HTMLElement) {
  if (field.ownerDocument.activeElement !== field) return;
  const heard: Event[] = [];
  const hear = (event: Event) => heard.push(event);
  field.addEventListener('blur', hear);
  field.blur();
  field.removeEventListener('blur', hear);
  if (heard.length > 0) return;
  field.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
  field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
}

/** Whether the person couldn't change it: disabled, or read-only with no list to pick from. */
export const locked = (element: Element) =>
  element.matches(':disabled') ||
  (element instanceof HTMLInputElement && element.readOnly && !isPickOnly(element)) ||
  (element instanceof HTMLTextAreaElement && element.readOnly) ||
  element.getAttribute('aria-disabled') === 'true' ||
  element.getAttribute('aria-readonly') === 'true';

/** How long a list may take to show the choice once its option is pressed. */
export const CHOICE_WAIT = 500;

export const later = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });
