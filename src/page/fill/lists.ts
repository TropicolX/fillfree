import { countryCodeOf } from '../../bank/standing';
import { degreeLevel, sameDegree } from '../../engine/degrees';
import { plain } from '../../engine/fit';
import { placeAmong, type Place } from '../../engine/place';
import { buttonChoice, shownChoice } from '../snapshot/choice';
import { isListButton, isPickOnly } from '../snapshot/controls';
import type { Field, FieldOption } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import { seen } from '../snapshot/shown';
import { seenText } from '../snapshot/text';
import { siteListOf } from '../sites/lists';
import { announce, CHOICE_WAIT, later, leave, locked, setValue, type FillResult } from './basics';

/*
 * Lists and typeaheads filled as a person fills them: a list opened and its option pressed, words
 * typed into a box and the option that names them taken, and what either offers read.
 */

/** How long a list may take to show its options once typed into, as a person would wait. */
export const LIST_WAIT = 1500;
/** How long a list may take to open and show its options once asked to. */
const OPEN_WAIT = 600;
/**
 * How long a list that says it's still looking may take in all, as Lever's lookup can.
 * Greenhouse's place search took up to 2 seconds to answer.
 */
const LOOKING_WAIT = 5000;

/**
 * Presses a list's option and says what the list holds after, or nothing when the press didn't
 * take. A list that took a choice shows it: it puts the option away, stops saying it's open, or
 * marks the option as selected (one that stays open does that). When it gives no sign at all,
 * some lists shut only once the person moves on, so focus leaves the field as a person's would,
 * and what the list keeps then is the answer: a list that never took the choice throws the typed
 * words away, and one that took it keeps it. Nothing is ever cleared after a press, so a choice
 * the list took is never wiped.
 */
export async function pressAndRead(
  box: Element,
  input: HTMLElement,
  option: Element,
): Promise<string> {
  const open = () => [box, input].some((each) => each.getAttribute('aria-expanded') === 'true');
  const holds = () =>
    input instanceof HTMLInputElement
      ? input.value.trim() || shownChoice(input)
      : buttonChoice(input);
  // Selected before the press says nothing about the press: some lists mark the highlighted one.
  const wasSelected = option.getAttribute('aria-selected') === 'true';
  // Nor does what the list showed before it: one that held a choice still shows it when a press
  // didn't take, so only a change, or the option's own words, is the press's.
  const before = holds();
  const wanted = plain(seenText(option));
  const holdsIt = () => holds() !== '' && (holds() !== before || plain(holds()) === wanted);
  press(option);
  const until = Date.now() + CHOICE_WAIT;
  while (Date.now() < until) {
    const selected = !wasSelected && option.getAttribute('aria-selected') === 'true';
    const took = !option.isConnected || !seen(option) || !open() || selected;
    if (took && holdsIt()) return holds();
    await later(25);
  }
  leave(input);
  await later(25);
  return holdsIt() ? holds() : '';
}

/** The list a combobox controls, while it shows. */
function listOf(box: Element): Element | null {
  const named = `${box.getAttribute('aria-controls') ?? ''} ${box.getAttribute('aria-owns') ?? ''}`;
  for (const id of named.split(/\s+/).filter(Boolean)) {
    const list = box.ownerDocument.getElementById(id);
    if (list !== null) return list;
  }
  return null;
}

/** The one option that names the words: the same words, or the same country by its code. */
function optionNaming(options: readonly Element[], text: string): Element | undefined {
  const wanted = plain(text);
  const country = countryCodeOf(text);
  const named = options.filter((option) => {
    const words = seenText(option);
    return plain(words) === wanted || (country !== undefined && countryCodeOf(words) === country);
  });
  // A degree by what it means where no choice says its words: "Bachelor's" for "B.A.".
  if (named.length === 0) return sameDegree(options, seenText, text);
  const [first, ...more] = named;
  return more.length === 0 ? first : undefined;
}

/** Presses an option as a click with no pointer does, which a list takes as a choice. */
function press(option: Element) {
  option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  option.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  if (option instanceof HTMLElement) option.click();
}

/** A key pressed in a field, as the page hears one. */
function key(field: Element, name: string) {
  field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  field.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true }));
}

/** A combobox's own text field: itself, or the one inside a wrapper that is the combobox. */
export const inputOf = (box: Element) =>
  box instanceof HTMLInputElement ? box : box.querySelector('input');

/** What a list is worked through: its own text field, or a list asked as a button, the button. */
const handleOf = (box: Element): HTMLElement | null =>
  isListButton(box) && box instanceof HTMLElement ? box : inputOf(box);

/** The options a list is showing now. */
function optionsShown(box: Element, input: Element): Element[] {
  const list = listOf(input) ?? listOf(box);
  return [...(list?.querySelectorAll('[role="option"]') ?? [])].filter((option) => seen(option));
}

/**
 * Opens a list without typing in it, as a person does from the keyboard: its field takes focus
 * and the down arrow is pressed, which opens a list written to the ARIA pattern. A list asked as
 * a button is pressed, unless it shows its options already. Gives its options once it shows
 * some, or none when it shows none in time: a list that only looks things up as the person
 * types has nothing to show yet.
 */
export async function openList(box: Element, input: HTMLElement): Promise<Element[]> {
  input.focus();
  if (input instanceof HTMLInputElement) key(input, 'ArrowDown');
  else if (optionsShown(box, input).length === 0) press(input);
  const more = waitFor(box, input, OPEN_WAIT);
  for (;;) {
    const options = optionsShown(box, input);
    if (options.length > 0 || !more()) return options;
    await later(25);
  }
}

/**
 * Whether a list says it's still looking its choices up: ARIA's `aria-busy`, or react-select's
 * loading notice (its `--loading` class), which Greenhouse's lists show while their search is out.
 */
export function looking(box: Element, input: Element): boolean {
  const list = listOf(input) ?? listOf(box);
  if (list === null) return false;
  return (
    list.getAttribute('aria-busy') === 'true' ||
    list.querySelector('[aria-busy="true"], [class*="menu-notice--loading"]') !== null
  );
}

/**
 * A wait for what a list shows: `ms` from now, and on while the list says it's still looking, up
 * to `LOOKING_WAIT` in all. Says whether there's still time.
 */
export function waitFor(box: Element, input: Element, ms: number): () => boolean {
  const started = Date.now();
  return () => {
    const spent = Date.now() - started;
    return spent < ms || (spent < LOOKING_WAIT && looking(box, input));
  };
}

/**
 * Shuts a list as a person does, with Escape, and by leaving its field if it still says it's
 * open or shows options. Greenhouse's lists, measured, aren't shut by an Escape sent as a script
 * sends one, and open again as its key comes up, "Loading..." before their options show;
 * leaving the field shuts them. Workable's take the focus to a box of their own as they open, and
 * only an Escape there shuts them: the field had the focus first, so what has it now is the list's.
 */
export async function shutList(box: Element, input: HTMLElement) {
  key(input, 'Escape');
  await later(25);
  const open = () =>
    [box, input].some((each) => each.getAttribute('aria-expanded') === 'true') ||
    optionsShown(box, input).length > 0;
  const focused = input.ownerDocument.activeElement;
  if (focused !== null && focused !== input && open()) {
    key(focused, 'Escape');
    await later(25);
  }
  if (open()) leave(input);
}

/**
 * Clears a list that shows its choice beside a field left empty, as a person at the keyboard
 * does: Backspace in the field. react-select's lists take it, so Greenhouse's do, and open their
 * menu with it, so the list is left after. One that keeps its choice (Greenhouse's "Country" does)
 * is left as it was. A field that holds its choice as words isn't touched: typing nothing into it
 * wouldn't say what its site still holds. Says whether the list shows no choice now.
 */
export async function clearList(box: Element): Promise<boolean> {
  const input = inputOf(box);
  if (input?.value !== '') return false;
  input.focus();
  key(input, 'Backspace');
  const until = Date.now() + CHOICE_WAIT;
  while (shownChoice(input) !== '' && Date.now() < until) await later(25);
  leave(input);
  await later(25);
  return shownChoice(input) === '';
}

/**
 * The choices a list offers, read by opening it and shutting it again. Many lists hold no options
 * until they're opened (every list on a Greenhouse page), so the plan
 * can't choose from them until then. This acts on the page, so it's done only in a run the person
 * started, never while a page is only being read. Nothing for a list that's gone, locked, or
 * shows nothing when opened.
 */
export async function listChoices(field: Field, ids: ElementIds): Promise<FieldOption[]> {
  const box = ids.elementOf(field.id);
  const input = box === undefined ? null : handleOf(box);
  if (box === undefined || input === null || locked(input)) return [];
  const options = await openList(box, input);
  const choices = options
    .map((option) => ({
      label: seenText(option),
      chosen: option.getAttribute('aria-selected') === 'true',
    }))
    .filter(({ label }) => label !== '')
    .map(({ label, chosen }) => ({ label, value: label, chosen }));
  await shutList(box, input);
  return choices;
}

/**
 * One of a list's choices chosen by its words: the list is opened, the one option that says
 * exactly those words is pressed, and the list is seen to hold a choice. When no one option says
 * them, the list is shut again and nothing is chosen.
 */
export async function chooseInList(box: Element, label: string): Promise<FillResult> {
  const input = handleOf(box);
  if (input === null) return { done: false, why: 'not-yet' };
  if (locked(input)) return { done: false, why: 'locked' };
  const wanted = plain(label);
  const [option, ...more] = (await openList(box, input)).filter(
    (each) => plain(seenText(each)) === wanted,
  );
  if (option === undefined || more.length > 0) {
    await shutList(box, input);
    return { done: false, why: 'gone' };
  }
  const value = await pressAndRead(box, input, option);
  return value === '' ? { done: false, why: 'refused' } : { done: true, value };
}

/** Whether a list says it has nothing, in react-select's notice for it, as Greenhouse's do. */
const saysNone = (box: Element, input: Element): boolean =>
  (listOf(input) ?? listOf(box))?.querySelector('[class*="__menu-notice--no-options"]') != null;

/**
 * Types words into a typeahead's box as a person does: it takes focus, and a key goes down
 * before the words change and comes up after. Some lists look nothing up for words that arrive
 * with no key (Lever's location box does none). Gives a way to ask whether a site's own list
 * has answered these words, where the box has one: watched from before the words go in, so
 * what it still shows from an earlier lookup isn't taken for its answer to these.
 *
 * Greenhouse's lists look up only what's typed while they're open, once they've been opened before,
 * as a person's press opens one first. Words typed into one that's shut open it, and it says it has
 * nothing without having looked: they're typed again, now it's open.
 */
export async function typeWords(
  box: Element,
  input: HTMLInputElement,
  typed: string,
): Promise<(() => boolean) | undefined> {
  const shut = ![box, input].some((each) => each.getAttribute('aria-expanded') === 'true');
  input.focus();
  const answered = siteListOf(input)?.watch();
  const last = typed.at(-1) ?? '';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: last, bubbles: true, cancelable: true }));
  setValue(input, typed);
  announce(input);
  input.dispatchEvent(new KeyboardEvent('keyup', { key: last, bubbles: true }));
  if (!shut || answered !== undefined) return answered;
  await later(25);
  if (saysNone(box, input)) {
    setValue(input, '');
    announce(input);
    await later(25);
    setValue(input, typed);
    announce(input);
  }
  return undefined;
}

/**
 * What a typeahead offers now: its site's own list's results, or the options of the list ARIA
 * names, the input's or in ARIA 1.1's pattern its wrapper's.
 */
export function offered(box: Element, input: HTMLInputElement): Element[] {
  const own = siteListOf(input);
  if (own !== undefined) return own.results();
  const list = listOf(input) ?? listOf(box);
  return [...(list?.querySelectorAll('[role="option"]') ?? [])];
}

/**
 * A typeahead filled as a person fills one: the box takes focus, the words are
 * typed, and once its list shows the one option naming them, that option is pressed, and the
 * list is seen to hold a choice. When no option names them in time, the words come out again, so
 * no half-filled field is left, the list is shut, and it's refused. The list is the one ARIA names, or the site's
 * own where it has no roles, which has answered once it shows results or says it has none.
 * Words that are a place go in as its town alone, which is what a list of places is searched by
 * (no site writes a place as a profile's line does), and the option taken is the one that is
 * their place by its parts. Words the person picked from what the box offered for their own
 * search go in by that search (`search`), and the option taken is the one that says them. A
 * degree whose words find nothing is chosen by its level from the list's own choices.
 */
export async function typeAhead(
  box: Element,
  text: string,
  place?: Place,
  search?: string,
): Promise<FillResult> {
  if (isListButton(box) && box instanceof HTMLElement) return chooseByWords(box, box, text, place);
  const input = inputOf(box);
  if (input === null) return { done: false, why: 'not-yet' };
  // In ARIA 1.1's pattern a wrapper is the combobox, and its input the one that can be locked.
  if (locked(input)) return { done: false, why: 'locked' };
  if (isPickOnly(input)) return chooseByWords(box, input, text, place);
  // A list finds what holds the words typed, so a country is typed by its full name: "UK" would
  // find no "United Kingdom".
  const country = countryCodeOf(text);
  const town = search === undefined ? (place?.city.trim() ?? '') : '';
  const typed =
    search ??
    (town !== ''
      ? town
      : country === undefined
        ? text
        : (new Intl.DisplayNames('en', { type: 'region' }).of(country) ?? text));
  const answered = await typeWords(box, input, typed);
  const more = waitFor(box, input, siteListOf(input)?.wait ?? LIST_WAIT);
  for (;;) {
    const options = offered(box, input);
    const option =
      place === undefined || town === ''
        ? optionNaming(options, text)
        : options[
            placeAmong(
              place,
              options.map((each) => seenText(each)),
            ) ?? -1
          ];
    if (option !== undefined) {
      // Done only once the list holds something: a press the page ignored filled nothing.
      const value = await pressAndRead(box, input, option);
      return value === '' ? { done: false, why: 'refused' } : { done: true, value };
    }
    // The site's own list answers all at once: once it has, with no result naming the words
    // or with its "nothing found", there's no more to wait for. Nor once the time is up; what
    // the list shows is looked at first, so a list that has just answered is seen.
    if (answered?.() === true || !more()) break;
    await later(50);
  }
  setValue(input, '');
  announce(input);
  if (place === undefined && search === undefined && degreeLevel(text) !== undefined) {
    return chooseDegree(box, input, text);
  }
  // A list may show every choice again as the words come out: it's left shut, as it was found.
  await shutList(box, input);
  return { done: false, why: 'refused' };
}

/**
 * A degree chosen by what it means, once its words found no choice that says them. Greenhouse's
 * lists search their choices by the words typed, so "B.A." finds none of their bachelor's
 * degrees. With the words out, the list shows its own choices again
 * (one that shut is opened), and the one choice at the degree's level is pressed. Where no one
 * choice is at that level in time, nothing is chosen, and the list is shut.
 */
async function chooseDegree(
  box: Element,
  input: HTMLInputElement,
  degree: string,
): Promise<FillResult> {
  if (![box, input].some((each) => each.getAttribute('aria-expanded') === 'true')) {
    input.focus();
    key(input, 'ArrowDown');
  }
  const more = waitFor(box, input, LIST_WAIT);
  for (;;) {
    const option = sameDegree(offered(box, input), seenText, degree);
    if (option !== undefined) {
      const value = await pressAndRead(box, input, option);
      return value === '' ? { done: false, why: 'refused' } : { done: true, value };
    }
    if (!more()) break;
    await later(50);
  }
  await shutList(box, input);
  return { done: false, why: 'refused' };
}

/**
 * Words for a list nothing can be typed into, as one asked as a button: it's opened, and the one
 * option that says them is pressed, the same words or the same country by its code, or with a
 * place, the place by its parts. Nothing is chosen where no one option says them.
 */
async function chooseByWords(
  box: Element,
  input: HTMLElement,
  text: string,
  place?: Place,
): Promise<FillResult> {
  const options = await openList(box, input);
  const town = place?.city.trim() ?? '';
  const option =
    place === undefined || town === ''
      ? optionNaming(options, text)
      : options[
          placeAmong(
            place,
            options.map((each) => seenText(each)),
          ) ?? -1
        ];
  if (option === undefined) {
    await shutList(box, input);
    return { done: false, why: 'refused' };
  }
  const value = await pressAndRead(box, input, option);
  return value === '' ? { done: false, why: 'refused' } : { done: true, value };
}

/** How long a typeahead's options must stay as they are to count as its answer to the words. */
const SETTLED = 150;

/**
 * What a typeahead offers for some words, as a person typing them would see (SPEC 2.3's "one
 * for you" cards ask it): the words are typed as `typeAhead` types them, the list is read once
 * it has answered (a site's own list says when; any other once its options have stayed as they
 * are a moment), and the words come out again and the list is shut, so nothing is filled. Each
 * option once, by its words. Nothing for a box that's gone, locked, only picked from, or isn't one.
 */
export async function lookUp(field: Field, words: string, ids: ElementIds): Promise<FieldOption[]> {
  const box = ids.elementOf(field.id);
  const input = box === undefined ? null : inputOf(box);
  if (box === undefined || input === null || locked(input) || isPickOnly(input)) return [];
  const answered = await typeWords(box, input, words.trim());
  const more = waitFor(box, input, siteListOf(input)?.wait ?? LIST_WAIT);
  let shown: string[] = [];
  let since = Date.now();
  for (;;) {
    const now = offered(box, input)
      .map((each) => seenText(each))
      .filter((label) => label !== '');
    if (answered?.() === true) {
      shown = now;
      break;
    }
    if (now.length !== shown.length || now.some((label, index) => label !== shown[index])) {
      shown = now;
      since = Date.now();
    } else if (now.length > 0 && Date.now() - since >= SETTLED) break;
    if (!more()) break;
    await later(25);
  }
  setValue(input, '');
  announce(input);
  await shutList(box, input);
  return [...new Set(shown)].map((label) => ({ label, value: label, chosen: false }));
}
