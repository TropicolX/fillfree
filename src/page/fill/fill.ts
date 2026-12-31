import { accepts, type Fit } from '../../engine/fit';
import type { Field } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import { keptOnlyANumber, knowNumberBox } from '../snapshot/number-boxes';
import { seenText } from '../snapshot/text';
import {
  announce,
  CHOICE_WAIT,
  later,
  locked,
  putWords,
  setValue,
  type FillResult,
} from './basics';
import { chooseInList, typeAhead } from './lists';
import { chooseSchool } from './school-list';

/**
 * A rich-text editor filled as typing fills it: it takes focus and what's in it is
 * selected. An editor that keeps its own record of the words (Lexical, Slate) is told of the typing
 * as the browser tells it, with "beforeinput", and takes the words its own way; one that doesn't
 * take that event gets them typed by the browser's own "insert text" command, which plain editors
 * and those reading the page take as typing (it sends no "beforeinput" of its own). Refused when
 * the words aren't in the editor after.
 */
function typeIntoEditor(editor: HTMLElement, text: string): FillResult {
  const page = editor.ownerDocument;
  editor.focus();
  const range = page.createRange();
  range.selectNodeContents(editor);
  const selection = page.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  const typing = new InputEvent('beforeinput', {
    inputType: 'insertText',
    data: text,
    bubbles: true,
    cancelable: true,
  });
  if (editor.dispatchEvent(typing)) {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- the one way to type that editors read as typing; every browser still has it, and no standard one does this yet.
    page.execCommand('insertText', false, text);
  }
  // The words it was given must be there now: an editor ignoring typing can still show a draft.
  const now = seenText(editor);
  const spaced = (words: string) => words.replace(/\s+/g, ' ').trim();
  return spaced(now).includes(spaced(text))
    ? { done: true, value: now }
    : { done: false, why: 'refused' };
}

/** Words typed into an input, a text area or a rich-text editor, as the page reads typing. */
function typeInto(element: Element, text: string): FillResult {
  if (element instanceof HTMLElement && element.isContentEditable) {
    return typeIntoEditor(element, text);
  }
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    return { done: false, why: 'not-yet' };
  }
  const held = element.value;
  putWords(element, text);
  // Words the field threw away, as a time field does with a date or a number field with words,
  // left it empty: not filled. A page that only reformats them (a phone's mask)
  // filled it, and says how.
  if (text !== '' && element.value === '') return { done: false, why: 'refused' };
  // One that kept the figures and dropped the rest holds what nobody said: it's put back.
  if (keptOnlyANumber(text, element.value)) {
    knowNumberBox(element);
    putWords(element, held);
    return { done: false, why: 'refused' };
  }
  return { done: true, value: element.value };
}

/** The option chosen: a list's by its value, a radio button by pressing it, as a person would. */
async function choose(
  element: Element,
  fitted: Extract<Fit, { kind: 'option' }>,
  ids: ElementIds,
): Promise<FillResult> {
  if (element instanceof HTMLSelectElement) {
    const option = [...element.options].find((each) => each.value === fitted.option.value);
    if (option === undefined) return { done: false, why: 'gone' };
    setValue(element, option.value);
    announce(element);
    return { done: true, value: option.label };
  }
  // A list box's options have no element of their own in the snapshot yet.
  if (fitted.option.id === undefined) return { done: false, why: 'not-yet' };
  const button = ids.elementOf(fitted.option.id);
  if (button === undefined) return { done: false, why: 'gone' };
  // A site's radio button may be drawn around one of the browser's, which is what takes a press:
  // Workable's are, and one on the box around it changes nothing.
  const pressed = button.querySelector('input[type="radio"]') ?? button;
  if (locked(button) || locked(pressed)) return { done: false, why: 'locked' };
  if (!(pressed instanceof HTMLElement)) return { done: false, why: 'not-yet' };
  pressed.click();
  // A site's own button that says whether it's pressed has to say so: one that doesn't took no
  // answer. The browser's own is chosen by the press, whatever a page wrote on it once.
  const says =
    button instanceof HTMLInputElement
      ? undefined
      : ['aria-pressed', 'aria-checked'].find((each) => button.hasAttribute(each));
  const took = says === undefined || (await comesToSay(button, says));
  return took ? { done: true, value: fitted.option.label } : { done: false, why: 'refused' };
}

/**
 * Whether a pressed button comes to say it's pressed. Not asked once, straight after the press:
 * a page that draws from its own state (React does) changes the button a moment after the click
 * has returned, so an answer it took would be called refused.
 */
async function comesToSay(button: Element, says: string): Promise<boolean> {
  const until = Date.now() + CHOICE_WAIT;
  for (;;) {
    if (button.getAttribute(says) === 'true') return true;
    if (Date.now() >= until) return false;
    await later(25);
  }
}

/**
 * Attaches a file to a file input as choosing it does (SPEC 4.7): the input is given the file and
 * told it changed, which is what a site's own code waits for, whether the input is seen or lies
 * unseen under the site's own button. Not done where the input says it doesn't take such a file:
 * the site would turn it down, and which file to give instead is the person's call.
 */
export function attach(field: Field, file: File, ids: ElementIds): FillResult {
  const input = ids.elementOf(field.id);
  if (input === undefined) return { done: false, why: 'gone' };
  if (!(input instanceof HTMLInputElement) || input.type !== 'file') {
    return { done: false, why: 'not-yet' };
  }
  if (locked(input)) return { done: false, why: 'locked' };
  if (!accepts(input.accept, file)) return { done: false, why: 'refused' };
  const chosen = new DataTransfer();
  chosen.items.add(file);
  input.files = chosen.files;
  announce(input);
  // A page may clear the input again as it hears of the file: then nothing was attached.
  return input.files.length === 1
    ? { done: true, value: file.name }
    : { done: false, why: 'refused' };
}

/**
 * Puts one planned fill into its field on the page: words into a text field,
 * a date or a rich-text editor, the option of a list, the radio button of a group, a typeahead's
 * option, a custom list's choice by its words. Nothing goes into a field that has gone from the page, or that the person couldn't change
 * either since the plan was made.
 */
export async function fill(field: Field, fitted: Fit, ids: ElementIds): Promise<FillResult> {
  const element = ids.elementOf(field.id);
  if (element === undefined) return { done: false, why: 'gone' };
  if (fitted.kind === 'text') {
    if (locked(element)) return { done: false, why: 'locked' };
    if (field.kind === 'combobox' && fitted.school === true) {
      return chooseSchool(element, fitted.text);
    }
    return field.kind === 'combobox'
      ? typeAhead(element, fitted.text, fitted.place, fitted.search)
      : typeInto(element, fitted.text);
  }
  // A box is ticked by `tick`, never here (answer.ts sends it there).
  if (fitted.kind === 'tick' || fitted.kind === 'ticks') return { done: false, why: 'gone' };
  if (element instanceof HTMLSelectElement && locked(element)) {
    return { done: false, why: 'locked' };
  }
  // A custom list's choice has no element until the list is open: it's chosen by its words.
  if (field.kind === 'combobox') return chooseInList(element, fitted.option.label);
  return choose(element, fitted, ids);
}
