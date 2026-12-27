import { fileAsked } from '../../engine/file-asked';
import { answerButtons, isControl } from './controls';
import { shown } from './shown';
import { seenText } from './text';

/** What a person reads for a control: its own label, its group's question, and any hint. */
export interface Question {
  label: string;
  /** The question a group of controls shares, as a fieldset's legend or a labelled group says it. */
  group: string;
  hint: string;
}

/** Roles whose controls are named by their own words, as a custom radio button's "Yes" is. */
const NAMED_BY_CONTENT = new Set(['radio', 'checkbox', 'switch']);

/** The ids an attribute lists. */
const idsIn = (element: Element | null, attribute: string): string[] =>
  (element?.getAttribute(attribute) ?? '').split(/\s+/).filter((id) => id !== '');

/** The seen text of the elements a list of ids names, in the control's own root. */
function byIds(control: Element, attribute: string, ids = idsIn(control, attribute)): string {
  const root = control.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return '';
  return ids
    .map((id) => root.getElementById(id))
    .map((element) => (element ? seenText(element) : ''))
    .filter((text) => text !== '')
    .join(' ');
}

/** What a person presses: a button, or a link drawn as one. */
const PRESSED = 'a, button, [role="button"]';

const attribute = (element: Element, name: string) => element.getAttribute(name)?.trim() ?? '';

/** An element's seen text, or none for no element. */
const textOf = (element: Element | undefined) => (element === undefined ? '' : seenText(element));

/** Whether one box lies over at least half of another. */
function covers(over: DOMRect, under: DOMRect): boolean {
  const across = Math.min(over.right, under.right) - Math.max(over.left, under.left);
  const down = Math.min(over.bottom, under.bottom) - Math.max(over.top, under.top);
  return across > 0 && down > 0 && across * down >= (under.width * under.height) / 2;
}

/**
 * The face a site draws for a file input: what a person sees and presses in its place ("Attach
 * resume/CV"), whose words say what pressing does, not what's asked. It's a link or a button the
 * input sits in, or the element the input is laid over, out of the flow. A plain wrapper round
 * the input is no face: it may hold the question itself.
 */
function faceOf(control: Element): Element | undefined {
  if (!(control instanceof HTMLInputElement) || control.type !== 'file') return undefined;
  const pressed = control.closest(PRESSED);
  if (pressed !== null) return pressed;
  const under = control.parentElement;
  if (under === null || under instanceof HTMLLabelElement) return undefined;
  const { position } = getComputedStyle(control);
  if (position !== 'absolute' && position !== 'fixed') return undefined;
  return covers(control.getBoundingClientRect(), under.getBoundingClientRect()) ? under : undefined;
}

/**
 * The text of the labels tied to a native control, by `for` or by wrapping it; for a custom control
 * built around a native one, as a combo box is around its text field, that one's labels. A label
 * wrapped round a file input's face as well as its question (Lever's is)
 * is read without the face's words, unless they're all it says.
 */
function labelsOf(control: Element): string {
  if (!('labels' in control)) {
    const inner = control.querySelector('input, textarea, select');
    return inner ? labelsOf(inner) : '';
  }
  const labels =
    'labels' in control ? (control.labels as NodeListOf<HTMLLabelElement> | null) : null;
  const face = faceOf(control);
  return [...(labels ?? [])]
    .map((label) =>
      face !== undefined && label.contains(face)
        ? seenText(label, face) || seenText(label)
        : seenText(label),
    )
    .filter((text) => text !== '')
    .join(' ');
}

/**
 * The text set just before a control with no label: "How did you hear about us?" in the block
 * before the one holding the list. It looks back from the control and up to three blocks out, and
 * stops at the first control, or a label that's another control's: that text is another question's.
 */
export function textBefore(control: Element): string {
  let at: Element | null = control;
  for (let level = 0; at !== null && level < 4; level++, at = at.parentElement) {
    for (let before = at.previousElementSibling; before; before = before.previousElementSibling) {
      const belongsElsewhere =
        isControl(before) ||
        [...before.querySelectorAll('*')].some(isControl) ||
        (before instanceof HTMLLabelElement && before.control !== null);
      if (belongsElsewhere) return '';
      const text = seenText(before);
      if (text !== '') return text;
    }
  }
  return '';
}

/** A label that names no control: its `for` is an id nothing has, and it wraps none. */
const namesNothing = (element: Element | null): element is HTMLLabelElement =>
  element instanceof HTMLLabelElement &&
  element.control === null &&
  ![...element.querySelectorAll('*')].some(isControl);

/** Whether a block asks one thing: the only control in it is this one, or part of it. */
export const asksOnly = (block: Element | null, together: readonly Element[]) =>
  block !== null &&
  [...block.querySelectorAll('*')]
    // A control that isn't drawn asks nothing: Ashby keeps a box out of sight under a yes or no.
    .filter((other) => isControl(other) && shown(other))
    .every((other) =>
      together.some((one) => other === one || other.contains(one) || one.contains(other)),
    );

/**
 * The label set before a control that names no control at all. A page that writes a label whose
 * `for` is an id nothing has still means it for what follows: Ashby does for a typeahead and a
 * yes or no. It looks back as `textBefore` does, and stops at another
 * control or another control's label: beyond those is another question.
 *
 * With other words between the label and the control, the label is the question only where its
 * block asks that one thing, and the words between are a line about it. Over several questions
 * it's a section's title, and the nearer words are each question's own. For a
 * question answered with several controls, `together` is all of them: its buttons, or its
 * radio buttons.
 */
function labelBefore(
  control: Element,
  together: readonly Element[] = [control],
): HTMLLabelElement | undefined {
  let wordsBetween = false;
  let at: Element | null = control;
  for (let level = 0; at !== null && level < 4; level++, at = at.parentElement) {
    for (let before = at.previousElementSibling; before; before = before.previousElementSibling) {
      if (namesNothing(before)) {
        const itsQuestion = !wordsBetween || asksOnly(before.parentElement, together);
        return itsQuestion ? before : undefined;
      }
      const anotherQuestion =
        isControl(before) ||
        before instanceof HTMLLabelElement ||
        [...before.querySelectorAll('*')].some(isControl);
      if (anotherQuestion) return undefined;
      wordsBetween ||= seenText(before) !== '';
    }
  }
  return undefined;
}

/** The nearest group a control is in. */
const groupAround = (control: Element) =>
  control.closest('fieldset, [role="radiogroup"], [role="group"]');

/**
 * The question of the group a control is in: its fieldset's legend, or with no legend the label
 * the fieldset starts with when that names no control (Ashby's groups); or else a labelled group's
 * label, which a fieldset can have too (Workable's). A fieldset's `aria-label` isn't one: a page
 * never draws it, and the question may be written just before the fieldset (`textBefore`).
 */
function groupOf(control: Element): string {
  const group = groupAround(control);
  if (group === null) return '';
  const asked = group instanceof HTMLFieldSetElement ? askedOf(group) : undefined;
  if (asked !== undefined) return seenText(asked);
  const labelled = byIds(group, 'aria-labelledby');
  if (labelled !== '' || group instanceof HTMLFieldSetElement) return labelled;
  return attribute(group, 'aria-label');
}

/** A radio button or a box, the browser's own or a site's. */
const isChoice = (control: Element) =>
  NAMED_BY_CONTENT.has(control.getAttribute('role') ?? '') ||
  (control instanceof HTMLInputElement && ['radio', 'checkbox'].includes(control.type));

/**
 * Whether an id is of the button a file input is given its file by, whose words say what pressing
 * does ("Choose file"), and not what's asked. One that says the site reads the file, as "Autofill
 * from resume" does, tells what the box is for.
 */
function isItsButton(control: Element, id: string): boolean {
  if (!(control instanceof HTMLInputElement) || control.type !== 'file') return false;
  const words = byIds(control, 'aria-labelledby', [id]).toLowerCase();
  const root = control.getRootNode() as Document | ShadowRoot;
  return root.getElementById(id)?.matches(PRESSED) === true && fileAsked(words) !== 'unknown';
}

/**
 * What the elements a control's `aria-labelledby` names say. Workable's name more than what tells
 * the control from others: each radio button its group's question before its own words, and each
 * file input its button after the question. Those are left out, unless they're all there is.
 */
function labelledBy(control: Element): string {
  const ids = idsIn(control, 'aria-labelledby');
  const its = idsIn(isChoice(control) ? groupAround(control) : null, 'aria-labelledby');
  return (
    byIds(
      control,
      'aria-labelledby',
      ids.filter((id) => !its.includes(id) && !isItsButton(control, id)),
    ) || byIds(control, 'aria-labelledby')
  );
}

/**
 * Whether a file input is asked by the labelled group made for it alone, where the site draws its
 * button beside the input: the button's words ("Add file", on Personio) say what pressing does,
 * and the group's name what's asked. With no such group, or none whose name is drawn, those words
 * may be all that names it; and they're kept where they say which file: "Autofill from resume".
 */
function askedByItsGroup(control: Element): boolean {
  if (!(control instanceof HTMLInputElement) || control.type !== 'file') return false;
  const button = control.previousElementSibling;
  const pressed = button?.matches(PRESSED) === true ? seenText(button) : '';
  if (pressed === '' || fileAsked(pressed.toLowerCase()) !== undefined) return false;
  const group = groupAround(control);
  if (group === null || group instanceof HTMLFieldSetElement) return false;
  return asksOnly(group, [control]) && byIds(group, 'aria-labelledby') !== '';
}

/** Where a fieldset's question is written: its legend, or the label it starts with that names no control. */
function askedOf(group: HTMLFieldSetElement): Element | undefined {
  const legend = group.querySelector(':scope > legend');
  if (legend !== null) return legend;
  const first = group.firstElementChild;
  return namesNothing(first) ? first : undefined;
}

/**
 * The elements a control's question is written in: its own labels and a label before it that
 * names no control; and for a question answered with several controls (`together`, all of
 * them, `control` the first), its fieldset's legend or first label. A page may mark any of
 * them as required in a way no text says, as a star its stylesheet draws. A control with a
 * question of its own takes nothing from its fieldset: a legend over several questions is a
 * section's title.
 */
export function askedIn(control: Element, together?: readonly Element[]): Element[] {
  const own =
    'labels' in control ? [...((control.labels as NodeListOf<Element> | null) ?? [])] : [];
  const group = together === undefined ? null : control.closest('fieldset');
  const groups = group === null ? undefined : askedOf(group);
  return [...own, labelBefore(control, together), groups].filter((each) => each !== undefined);
}

/**
 * The question set before a group of controls in a label that names no control: before its
 * first member, past a line about it. A real Ashby form puts two points of advice between a
 * yes or no's question and its buttons.
 */
export const askedBefore = (members: readonly Element[]): string => {
  const [first] = members;
  return first === undefined ? '' : textOf(labelBefore(first, members));
};

/**
 * A placeholder that only says to type, never what: "Type your response" (on each of Lever's own
 * questions, whose words sit in a block above the box), "Type here…", "Enter your answer". It
 * names no question, so the text set before the box does.
 */
const ONLY_TYPE =
  /^(?:please\s+)?(?:(?:type|enter|write|add|start typing)(?:\s+(?:in\s+)?(?:your|an?|the))?(?:\s+(?:response|answer|reply|text))?(?:\s+here)?|your\s+(?:response|answer|reply))\s*[.…:]*$/iu;

/** A control's placeholder, where it names what's asked. */
function placeholderOf(control: Element): string {
  const placeholder = attribute(control, 'placeholder');
  return ONLY_TYPE.test(placeholder) ? '' : placeholder;
}

/**
 * What a person reads for a control. Its label is the first a page gives of what a person can see:
 * the elements its `aria-labelledby` names, its own `<label>`s, its own words (a custom radio
 * button's), a label before it that names no control, its placeholder where that names what's
 * asked, the text set just before it. Only when none does, its `aria-label` or its title, which a
 * page never draws: a name nobody sees never beats one they do, so text a page hides can't stand in
 * for the question (SPEC 2.4). It has none where its group asks it.
 */
export function questionOf(control: Element): Question {
  // A custom radio button's own words name it, and so do an answer button's.
  const named =
    NAMED_BY_CONTENT.has(control.getAttribute('role') ?? '') || answerButtons(control).length > 0;
  const ownWords = named ? seenText(control) : '';
  const label =
    labelledBy(control) ||
    labelsOf(control) ||
    ownWords ||
    textOf(labelBefore(control)) ||
    placeholderOf(control) ||
    (askedByItsGroup(control)
      ? ''
      : textBefore(control) || attribute(control, 'aria-label') || attribute(control, 'title'));
  return { label, group: groupOf(control), hint: byIds(control, 'aria-describedby') };
}
