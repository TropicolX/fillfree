/*
 * What every fill shares: what came of it, a value set and told to the page as typing does, a
 * field the person couldn't change either, and how long a page may take to show a choice.
 */

/**
 * What happened to one fill: put in, with what the field holds now, or why not. It's gone from the
 * page, locked, holding something already ("filled"), refused by the page, or of a kind fillfree
 * can't fill yet.
 */
export type FillResult =
  | { done: true; value: string }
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

/** Whether the person couldn't change it either: disabled, or read-only. */
export const locked = (element: Element) =>
  element.matches(':disabled') ||
  (element instanceof HTMLInputElement && element.readOnly) ||
  (element instanceof HTMLTextAreaElement && element.readOnly) ||
  element.getAttribute('aria-disabled') === 'true' ||
  element.getAttribute('aria-readonly') === 'true';

/** How long a list may take to show the choice once its option is pressed. */
export const CHOICE_WAIT = 500;

export const later = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });
