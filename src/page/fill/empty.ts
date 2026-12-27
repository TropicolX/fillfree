import type { Field } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import { seenText } from '../snapshot/text';
import { announce, locked, putWords, setValue } from './basics';
import { clearList, inputOf } from './lists';
import { isTicked, setTicked, TICKED, ticksOf } from './tick';

/**
 * What happened to one emptying: done, or why not. It's gone from the page, locked, "changed"
 * (it no longer holds what fillfree put in, so it's the person's now and is left as it is), or
 * of a kind fillfree can't empty yet. `at`, for a file the site holds apart from its input, is
 * what shows it on the page now.
 */
export type EmptyResult =
  { done: true } | { done: false; why: 'gone' | 'locked' | 'changed' | 'not-yet'; at?: string };

const spaced = (words: string) => words.replace(/\s+/g, ' ').trim();

/**
 * Whether a native list holds that one choice and no other. A list that takes several may hold
 * fillfree's choice and others the person added since: then it isn't only fillfree's any more,
 * and setting or clearing it would wipe theirs.
 */
const holdsOnly = (list: HTMLSelectElement, was: string) => {
  const chosen = [...list.selectedOptions];
  return chosen.length === 1 && chosen[0]?.label === was;
};

/**
 * Whether a field still holds exactly what a fill of fillfree's said it held (`was`). Then it's
 * still fillfree's to change, when the person changes an answer they gave on a card; anything
 * else in it is the person's own. Never true of a file input: a file is taken out, not replaced.
 */
export function stillHolds(field: Field, was: string, ids: ElementIds): boolean {
  const element = ids.elementOf(field.id);
  if (element === undefined) return false;
  if (element instanceof HTMLSelectElement) return holdsOnly(element, was);
  if (field.kind === 'choice') return field.options.find(({ chosen }) => chosen)?.label === was;
  if (field.kind === 'combobox') {
    return typeof field.value === 'string' && spaced(field.value) === spaced(was);
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    return spaced(seenText(element)) === spaced(was);
  }
  if (element instanceof HTMLInputElement && element.type === 'file') return false;
  return (
    (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) &&
    element.value === was
  );
}

/** How long an editor may take to show it's empty once told of the deleting. */
const EMPTY_WAIT = 500;

const later = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

/**
 * A rich-text editor emptied as selecting everything in it and deleting does, told the way the
 * fill tells it of typing: an editor that keeps its own record of the words (Lexical, Slate)
 * takes a change only from "beforeinput", and deletes its own way; one that doesn't take that
 * event has the words deleted by the browser's own command, which sends no "beforeinput" of its
 * own. Such an editor draws from its record a moment later, so it's looked at for a while, not
 * once: one that still shows words, or shows them again, wasn't emptied.
 */
async function emptyEditor(editor: HTMLElement): Promise<EmptyResult> {
  const page = editor.ownerDocument;
  editor.focus();
  const range = page.createRange();
  range.selectNodeContents(editor);
  const selection = page.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  const deleting = new InputEvent('beforeinput', {
    inputType: 'deleteContentBackward',
    bubbles: true,
    cancelable: true,
  });
  if (editor.dispatchEvent(deleting)) {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- the one way to delete that editors read as a person's deleting; every browser still has it, and no standard one does this yet.
    page.execCommand('delete');
  }
  // Empty at the end of the wait, not only at some moment in it: an editor that draws its
  // words back from its own record a moment after isn't empty.
  await later(EMPTY_WAIT);
  return seenText(editor) === '' ? { done: true } : { done: false, why: 'not-yet' };
}

/**
 * Takes out of a field what fillfree put in (SPEC 5's trust item: what it does can be undone):
 * `was` is what the fill said the field held. Words, a native list's choice and an attached
 * file are taken out the way the page's own code notices. Nothing is touched that holds
 * anything else by now. A box fillfree ticked is unticked, and of a group, the ones it ticked.
 * A site's own list is cleared from the keyboard, where it takes that. Three kinds have no way
 * out that a page is sure to take, so those say "not yet": a list that keeps its choice; an
 * answer given by pressing one of a site's own buttons; and a radio button, which a person can't
 * uncheck either, and which a page that keeps its own record of the answer (React does) would go
 * on holding however the button were made to look.
 */
export async function empty(field: Field, was: string, ids: ElementIds): Promise<EmptyResult> {
  const element = ids.elementOf(field.id);
  if (element === undefined) return { done: false, why: 'gone' };
  if (element instanceof HTMLInputElement && element.type === 'file') {
    if (locked(element)) return { done: false, why: 'locked' };
    const names = [...(element.files ?? [])].map(({ name }) => name);
    if (names.length !== 1 || names[0] !== was) return { done: false, why: 'changed' };
    element.files = new DataTransfer().files;
    announce(element);
    return { done: true };
  }
  if (element instanceof HTMLSelectElement) {
    if (locked(element)) return { done: false, why: 'locked' };
    if (!holdsOnly(element, was)) return { done: false, why: 'changed' };
    // Back to the choice that says none is made, where the list has one: else to no choice.
    const none = [...element.options].find((option) => option.value === '');
    if (none === undefined) element.selectedIndex = -1;
    else setValue(element, none.value);
    announce(element);
    return { done: true };
  }
  if (field.kind === 'choice') {
    const chosen = field.options.find((option) => option.chosen);
    return { done: false, why: chosen?.label === was ? 'not-yet' : 'changed' };
  }
  // A box is unticked as a person unticks one, where it's still ticked as fillfree left it.
  if (field.kind === 'checkbox' || field.kind === 'switch') {
    if (was !== TICKED || !isTicked(element)) return { done: false, why: 'changed' };
    if (locked(element)) return { done: false, why: 'locked' };
    return (await setTicked(element, false)) ? { done: true } : { done: false, why: 'not-yet' };
  }
  // A group's boxes, where exactly the ones fillfree ticked are ticked still: with one more or
  // one fewer, the person has been at it since, and it's theirs.
  if (field.kind === 'checkboxes') {
    const ticked = field.options.filter((option) => option.chosen);
    if (ticksOf(ticked.map(({ label }) => label)) !== was) return { done: false, why: 'changed' };
    const boxes = ticked.map(({ id }) => (id === undefined ? undefined : ids.elementOf(id)));
    if (!boxes.every((box) => box !== undefined)) return { done: false, why: 'not-yet' };
    if (boxes.some(locked)) return { done: false, why: 'locked' };
    let all = true;
    for (const box of boxes) all = (await setTicked(box, false)) && all;
    return all ? { done: true } : { done: false, why: 'not-yet' };
  }
  if (field.kind === 'combobox') {
    if (!stillHolds(field, was, ids)) return { done: false, why: 'changed' };
    // Where a wrapper is the list, the lock is on the text field in it.
    if (locked(element) || locked(inputOf(element) ?? element)) {
      return { done: false, why: 'locked' };
    }
    return (await clearList(element)) ? { done: true } : { done: false, why: 'not-yet' };
  }
  if (locked(element)) return { done: false, why: 'locked' };
  if (element instanceof HTMLElement && element.isContentEditable) {
    return spaced(seenText(element)) === spaced(was)
      ? emptyEditor(element)
      : { done: false, why: 'changed' };
  }
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    return { done: false, why: 'not-yet' };
  }
  if (element.value !== was) return { done: false, why: 'changed' };
  putWords(element, '');
  return element.value === '' ? { done: true } : { done: false, why: 'not-yet' };
}
