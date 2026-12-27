import {
  mayBeListed,
  OTHER_SEARCHES,
  otherAmong,
  schoolAmong,
  schoolSearches,
} from '../../engine/schools';
import { isListButton, isPickOnly } from '../snapshot/controls';
import { seenText } from '../snapshot/text';
import { siteListOf } from '../sites/lists';
import { announce, later, locked, setValue, type FillResult } from './basics';
import {
  inputOf,
  LIST_WAIT,
  looking,
  offered,
  openList,
  pressAndRead,
  shutList,
  typeWords,
  waitFor,
} from './lists';

/*
 * A school chosen in a custom list. Such a list has thousands, and shows only what the words typed
 * find: Greenhouse's, measured, has 2,466 and shows the first hundred till it's searched, on its own
 * server, for names holding exactly the words typed. So a comma or an accent of the resume's hides a
 * school that's there, and "Other", for one that isn't, is only found by typing it.
 */

const labelsOf = (options: readonly Element[]) => options.map((each) => seenText(each));

/**
 * What a list shows for some words: as soon as it shows the one wanted, else once it has answered.
 * It has where it said it was looking and stopped, where its site's own list says so, or once the
 * time a person would wait is up.
 */
async function shownFor(
  box: Element,
  input: HTMLInputElement,
  words: string,
  wanted: (labels: readonly string[]) => number | undefined,
): Promise<Element[]> {
  const answered = await typeWords(box, input, words);
  const more = waitFor(box, input, siteListOf(input)?.wait ?? LIST_WAIT);
  let looked = false;
  for (;;) {
    const still = looking(box, input);
    const options = offered(box, input);
    if (wanted(labelsOf(options)) !== undefined) return options;
    if ((looked && !still) || answered?.() === true || !more()) return options;
    looked ||= still;
    await later(25);
  }
}

/** Presses the option at a place among them, and says what the list holds after. */
async function choose(
  box: Element,
  input: HTMLElement,
  option: Element,
  other: boolean,
): Promise<FillResult> {
  const value = await pressAndRead(box, input, option);
  if (value === '') return { done: false, why: 'refused' };
  return other ? { done: true, value, other: true } : { done: true, value };
}

/** A school in a list nothing can be typed into, as a button: from all it shows once open. */
async function fromAll(box: Element, input: HTMLElement, school: string): Promise<FillResult> {
  const options = await openList(box, input);
  const labels = labelsOf(options);
  const same = schoolAmong(labels, school);
  const at = same ?? (mayBeListed(labels, school) ? undefined : otherAmong(labels));
  const option = at === undefined ? undefined : options[at];
  if (option !== undefined) return choose(box, input, option, same === undefined);
  await shutList(box, input);
  return { done: false, why: 'refused' };
}

/**
 * Chooses a school in a custom list, searching it a few ways (`schoolSearches`) for the one choice
 * that names it. Where none does and nothing the list showed could be it, its choice for a school it
 * doesn't have is taken, and the result says so (`other`). Else the words come out, the list is
 * shut, and it's refused: the person's to pick.
 */
export async function chooseSchool(box: Element, school: string): Promise<FillResult> {
  if (isListButton(box) && box instanceof HTMLElement) {
    return locked(box) ? { done: false, why: 'locked' } : fromAll(box, box, school);
  }
  const input = inputOf(box);
  if (input === null) return { done: false, why: 'not-yet' };
  if (locked(input)) return { done: false, why: 'locked' };
  if (isPickOnly(input)) return fromAll(box, input, school);
  const shown: string[] = [];
  const found = async (words: string, among: (labels: readonly string[]) => number | undefined) => {
    const options = await shownFor(box, input, words, among);
    const labels = labelsOf(options);
    shown.push(...labels);
    const at = among(labels);
    return at === undefined ? undefined : options[at];
  };
  for (const words of schoolSearches(school)) {
    const option = await found(words, (labels) => schoolAmong(labels, school));
    if (option !== undefined) return choose(box, input, option, false);
  }
  if (!mayBeListed(shown, school)) {
    for (const words of OTHER_SEARCHES) {
      const option = await found(words, otherAmong);
      if (option !== undefined) return choose(box, input, option, true);
    }
  }
  setValue(input, '');
  announce(input);
  await shutList(box, input);
  return { done: false, why: 'refused' };
}
