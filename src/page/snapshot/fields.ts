import { buttonChoice, shownChoice } from './choice';
import { answerButtons, controlsOf, isListButton, isPickOnly } from './controls';
import { filesIn } from './files';
import type { ElementIds } from './ids';
import { isNumberBox } from './number-boxes';
import { entryAround, type EntryLine } from '../sites/entries';
import { siteListOf } from '../sites/lists';
import { askedBefore, askedIn, questionOf, textBefore } from './question';
import { seenText } from './text';

/** What a field takes, as the form engine fills it. */
export type FieldKind =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'number'
  | 'date'
  | 'month'
  | 'password'
  | 'longText'
  | 'select'
  | 'choice'
  | 'checkbox'
  | 'checkboxes'
  | 'file'
  | 'combobox'
  | 'listbox'
  | 'switch'
  | 'slider'
  | 'editable';

/** One of a field's choices; a radio button or a box in a group has its own ID. */
export interface FieldOption {
  id?: string;
  label: string;
  value: string;
  chosen: boolean;
}

/** What a field allows, where the page says. */
export interface FieldLimits {
  inputType?: string;
  autocomplete?: string;
  maxLength?: number;
  multiple?: boolean;
  accept?: string;
  min?: string;
  max?: string;
  /** How a box for words wants a date written, as its placeholder says: "MM/YYYY". */
  format?: string;
}

/** A question on the page, as the form engine and the model read it. */
export interface Field {
  /** Its control's ID, or a group's first member's. */
  id: string;
  kind: FieldKind;
  /** What it asks: a group's question, or its own label, less a required mark. */
  label: string;
  /** The question of a fieldset or group it's part of, when it isn't one itself. */
  group: string;
  hint: string;
  value: string | boolean | string[];
  options: FieldOption[];
  required: boolean;
  /** Disabled or read-only: the person can't change it, so neither does fillfree. */
  locked: boolean;
  limits: FieldLimits;
  /**
   * A choice the page holds as its own markup sets it, which no one chose: a list on the option it
   * opens on, a box ticked from the start. Read for the browser's own lists, radios and boxes;
   * left out for anything else, and where it holds no choice.
   */
  byDefault?: true;
  /**
   * Not the application's: asked in a form beside it, a newsletter's or a site's search, or where
   * the site keeps its own (`besideTheApplication`). Said as the page is read for fillfree.
   */
  apart?: true;
  /**
   * The jobs or schools a form has in already, for a field of one more, where the form takes them
   * one at a time and shows those as words (`entryAround`).
   */
  lines?: EntryLine[];
}

const INPUT_KINDS: Record<string, FieldKind> = {
  email: 'email',
  tel: 'tel',
  url: 'url',
  number: 'number',
  range: 'slider',
  date: 'date',
  'datetime-local': 'date',
  time: 'date',
  week: 'date',
  month: 'month',
  password: 'password',
  file: 'file',
};
const ROLE_KINDS: Record<string, FieldKind> = {
  textbox: 'editable',
  searchbox: 'text',
  combobox: 'combobox',
  listbox: 'listbox',
  checkbox: 'checkbox',
  switch: 'switch',
  spinbutton: 'number',
  slider: 'slider',
};

/**
 * The mark a site puts on a required question: an asterisk, or one of its look-alikes (Lever
 * writes "✱"). It sits at a question's end or its start: "Full name *",
 * "✱ Email". Left in, it's read as part of the question, and "Full name✱" isn't a name any more.
 */
const MARK = '[*＊∗⁎✱✲✳﹡]';
const MARKED = new RegExp(`^\\s*${MARK}|${MARK}\\s*$`, 'u');
const MARKS = new RegExp(`^(\\s*${MARK})+\\s*|\\s*(${MARK}\\s*)+$`, 'gu');

/** Whether a question's words carry a required mark. */
const isMarked = (asked: string) => MARKED.test(asked);
/** A question's words less its required mark. */
const unmarked = (asked: string) => asked.replace(MARKS, '');

const flag = (element: Element, name: string) => element.getAttribute(name) === 'true';

/** What a stylesheet draws before or after an element when it's a required mark and nothing else. */
const DRAWN_MARK = new RegExp(`^["']\\s*${MARK}\\s*["']$`, 'u');

/**
 * Whether a page marks a control's question as required with a star its stylesheet draws: a
 * class on the label and `::after { content: "*" }`, so the star is in no text and on no control
 * (Ashby marks every required question this way).
 */
const starDrawn = (control: Element, together?: readonly Element[]) =>
  askedIn(control, together).some((asked) =>
    ['::before', '::after'].some((drawn) =>
      DRAWN_MARK.test(getComputedStyle(asked, drawn).content),
    ),
  );

/** A field no one can see that a site's own dropdown sends its choice in, and must have one. */
const SENT_REQUIRED = 'input[required][aria-hidden="true"]';

/**
 * Whether a site's own dropdown says it must be answered only on the field it sends, hidden beside
 * it, as Workable's do: their star stands outside the label. It's this one's while what holds them
 * both holds no other question.
 */
function sentRequired(element: Element, kind: FieldKind, seen: ReadonlySet<Element>): boolean {
  if (kind !== 'combobox') return false;
  const others = [...seen].filter((each) => each !== element);
  let at = element.parentElement;
  while (at !== null && !(at instanceof HTMLFormElement)) {
    if (others.some((each) => at?.contains(each))) return false;
    if (at.querySelector(SENT_REQUIRED) !== null) return true;
    at = at.parentElement;
  }
  return false;
}

/**
 * A box for words that a date picker (react-datepicker, Ashby's) reads a date from: the page keeps
 * the day it reads, never the words, so it's a date field.
 */
const inDatePicker = (element: Element) =>
  element instanceof HTMLInputElement &&
  element.type === 'text' &&
  element.closest('.react-datepicker__input-container') !== null;

/** What a lone control asks, its kind, and the value it holds. */
function kindOf(element: Element): FieldKind {
  // A list asked as a button is a list whose choices show once it's opened, as a custom one's.
  if (isListButton(element)) return 'combobox';
  const role = element.getAttribute('role') ?? '';
  if (role !== '' && role in ROLE_KINDS) return ROLE_KINDS[role] ?? 'text';
  // A box with a list of the site's own under it is a typeahead, though it has no role to say so.
  if (siteListOf(element) !== undefined) return 'combobox';
  if (element instanceof HTMLInputElement) {
    if (element.type === 'checkbox') return 'checkbox';
    if (inDatePicker(element)) return 'date';
    return INPUT_KINDS[element.type] ?? (isNumberBox(element) ? 'number' : 'text');
  }
  if (element instanceof HTMLTextAreaElement) return isNumberBox(element) ? 'number' : 'longText';
  if (element instanceof HTMLSelectElement) return 'select';
  return 'editable';
}

function valueOf(element: Element, kind: FieldKind, options: FieldOption[]): Field['value'] {
  const chosen = options.filter((option) => option.chosen).map((option) => option.label);
  if (kind === 'checkbox' || kind === 'switch') {
    return element instanceof HTMLInputElement ? element.checked : flag(element, 'aria-checked');
  }
  if (element instanceof HTMLSelectElement) return element.multiple ? chosen : (chosen[0] ?? '');
  if (kind === 'listbox') return flag(element, 'aria-multiselectable') ? chosen : (chosen[0] ?? '');
  if (element instanceof HTMLInputElement && element.type === 'file') return filesIn(element);
  if (isListButton(element)) return buttonChoice(element);
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    // A custom list often keeps its text field empty and shows the choice beside it.
    return kind === 'combobox' && element.value === '' ? shownChoice(element) : element.value;
  }
  const inner = element.querySelector('input, textarea');
  if (inner instanceof HTMLInputElement || inner instanceof HTMLTextAreaElement) return inner.value;
  return (
    element.getAttribute('aria-valuetext') ??
    element.getAttribute('aria-valuenow') ??
    seenText(element)
  );
}

function optionsOf(element: Element): FieldOption[] {
  if (element instanceof HTMLSelectElement) {
    return [...element.options].map((option) => ({
      label: option.label.trim(),
      value: option.value,
      chosen: option.selected,
    }));
  }
  if (element.getAttribute('role') === 'listbox') {
    return [...element.querySelectorAll('[role="option"]')].map((option) => ({
      label: seenText(option),
      value: seenText(option),
      chosen: flag(option, 'aria-selected'),
    }));
  }
  return [];
}

/** A placeholder that says how a date is written: "MM/YYYY", "DD/MM/YYYY", "YYYY-MM". */
const DATE_FORMAT = /^(?:MM|DD|YYYY|YY)(?:[/.\- ](?:MM|DD|YYYY|YY)){1,2}$/;

function limitsOf(element: Element): FieldLimits {
  const limits: FieldLimits = {};
  const autocomplete = element.getAttribute('autocomplete');
  if (autocomplete) limits.autocomplete = autocomplete;
  const placeholder = element.getAttribute('placeholder')?.trim().toUpperCase() ?? '';
  if (DATE_FORMAT.test(placeholder)) limits.format = placeholder;
  // A date picker reads a day typed as it writes one, MM/dd/yyyy unless the site sets another.
  // Other words it hands to the browser, which reads 2027-01-15 as midnight UTC: the 14th west
  // of London.
  else if (inDatePicker(element)) limits.format = 'MM/DD/YYYY';
  if (element instanceof HTMLInputElement) {
    limits.inputType = element.type;
    if (element.accept) limits.accept = element.accept;
    if (element.multiple) limits.multiple = true;
    if (element.min) limits.min = element.min;
    if (element.max) limits.max = element.max;
  }
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    if (element.maxLength > 0) limits.maxLength = element.maxLength;
  }
  if (element instanceof HTMLSelectElement && element.multiple) limits.multiple = true;
  if (flag(element, 'aria-multiselectable')) limits.multiple = true;
  return limits;
}

/** A native field's own state, where it has one: a custom control keeps its in ARIA attributes. */
const native = (element: Element) => element as Partial<HTMLInputElement>;

const locked = (element: Element) =>
  native(element).disabled === true ||
  (native(element).readOnly === true && !isPickOnly(element)) ||
  flag(element, 'aria-disabled') ||
  flag(element, 'aria-readonly');

/**
 * The boxes a question is answered with when each has a name of its own: the boxes of a
 * fieldset, or a labelled group, that holds nothing but boxes and has a question, as Ashby
 * writes "tick all that apply". A group that asks other things too
 * is a section of the form, and its boxes are questions of their own.
 */
function boxesTogether(box: HTMLInputElement, seen: ReadonlySet<Element>): Element[] | undefined {
  const set = box.closest('fieldset, [role="group"]');
  if (set === null || questionOf(box).group === '') return undefined;
  // Only what a person can see is counted: a control that isn't drawn asks nothing, so it
  // neither makes a group of one box nor stops the boxes that show being one.
  const controls = [...set.querySelectorAll('*')].filter((each) => seen.has(each));
  const boxes = controls.filter(
    (each) => each instanceof HTMLInputElement && each.type === 'checkbox',
  );
  return boxes.length > 1 && boxes.length === controls.length ? boxes : undefined;
}

/**
 * The members of a control's group: radio buttons sharing a name in its form (read from the form's
 * own list, which holds those tied to it from outside it), or outside any form; checkboxes sharing
 * a name, when there are several; before that, the boxes of a group that holds nothing but
 * boxes; a radio group's radios; or the buttons a question is answered with. A radio button with no name
 * is a group of its own, never a field to type in.
 */
function groupOf(
  element: Element,
  root: Element,
  seen: ReadonlySet<Element>,
): Element[] | undefined {
  if (
    element instanceof HTMLInputElement &&
    (element.type === 'radio' || element.type === 'checkbox')
  ) {
    const radio = element.type === 'radio';
    // Asked before the boxes' names are: where a group holds nothing but boxes they're one
    // question whatever they're named, so no box is in two.
    const together = radio ? undefined : boxesTogether(element, seen);
    if (together !== undefined) return together;
    if (element.name === '') return radio ? [element] : besideGroup(element, root, seen);
    const members = namedAlike(element, root);
    if (radio) return members.includes(element) ? members : [element];
    return members.length > 1 ? withUnnamed(members, seen) : undefined;
  }
  if (element.getAttribute('role') === 'radio') {
    const group = element.closest('[role="radiogroup"]');
    return group ? [...group.querySelectorAll('[role="radio"]')] : [element];
  }
  // A question asked as buttons that say whether they're pressed: one choice among them.
  const buttons = answerButtons(element);
  return buttons.length > 0 ? buttons : undefined;
}

/**
 * A named group's boxes, with the boxes beside them that have no name, where all they share holds
 * nothing else a person can see: Lever's "Custom" pronouns box, which only opens a box to write
 * in, is one of the group's choices, as a group that holds nothing but boxes is one question.
 */
function withUnnamed(members: HTMLInputElement[], seen: ReadonlySet<Element>): Element[] {
  const holder = holderOf(members);
  if (holder === null) return members;
  const controls = [...holder.querySelectorAll('*')].filter((each) => seen.has(each));
  const boxes = controls.filter(
    (each): each is HTMLInputElement =>
      each instanceof HTMLInputElement && each.type === 'checkbox',
  );
  const theirs = boxes.every((box) => members.includes(box) || box.name === '');
  return boxes.some((box) => !members.includes(box)) && boxes.length === controls.length && theirs
    ? boxes
    : members;
}

/** The controls of an input's type sharing its name in its form, or outside any form. */
function namedAlike(element: HTMLInputElement, root: Element): HTMLInputElement[] {
  const pool = element.form ? [...element.form.elements] : [...root.querySelectorAll('input')];
  return pool.filter(
    (other): other is HTMLInputElement =>
      other instanceof HTMLInputElement &&
      other.type === element.type &&
      other.name === element.name &&
      other.form === element.form,
  );
}

/**
 * The named group a box with no name is one of the choices of, by `withUnnamed`, when it comes
 * before the group's named boxes: looked for in what holds it, until that holds something else.
 */
function besideGroup(
  box: HTMLInputElement,
  root: Element,
  seen: ReadonlySet<Element>,
): Element[] | undefined {
  for (let holder = box.parentElement; holder !== null; holder = holder.parentElement) {
    const controls = [...holder.querySelectorAll('*')].filter((each) => seen.has(each));
    const boxes = controls.filter(
      (each): each is HTMLInputElement =>
        each instanceof HTMLInputElement && each.type === 'checkbox',
    );
    if (boxes.length < controls.length) return undefined;
    const named = boxes.find((each) => each.name !== '');
    if (named === undefined) continue;
    const members = namedAlike(named, root);
    const group = members.length > 1 ? withUnnamed(members, seen) : members;
    return group.includes(box) ? group : undefined;
  }
  return undefined;
}

/** The nearest element holding every member of a group. */
function holderOf(members: readonly Element[]): Element | null {
  let holder = members[0]?.parentElement ?? null;
  while (holder !== null && !members.every((member) => holder?.contains(member))) {
    holder = holder.parentElement;
  }
  return holder;
}

/**
 * Whether the browser's own list, radios or boxes hold the choice their markup sets: each box or
 * radio as its `checked` attribute has it, and a list on the options its `selected` attributes
 * name, or on its first where none does, as a list opens on its first. Something chosen since
 * differs, as scripts that draw a form set what it opens on only as they first draw it.
 */
function asMarkupSets(controls: readonly Element[]): boolean {
  return controls.every((control) => {
    if (control instanceof HTMLSelectElement) {
      const options = [...control.options];
      return options.some((option) => option.defaultSelected)
        ? options.every((option) => option.selected === option.defaultSelected)
        : !control.multiple && control.selectedIndex === 0;
    }
    return control instanceof HTMLInputElement && control.checked === control.defaultChecked;
  });
}

/** Whether the browser's own list, radios or boxes hold a choice: an option with a value, a tick. */
const holdChoice = (controls: readonly Element[]) =>
  controls.some((control) =>
    control instanceof HTMLSelectElement
      ? [...control.selectedOptions].some((option) => option.value !== '')
      : control instanceof HTMLInputElement && control.checked,
  );

/** `byDefault` for a field's controls, where they hold a choice as their markup sets it. */
const byDefault = (controls: readonly Element[]): Pick<Field, 'byDefault'> =>
  holdChoice(controls) && asMarkupSets(controls) ? { byDefault: true } : {};

function groupField(members: Element[], ids: ElementIds): Field {
  const [first] = members as [Element, ...Element[]];
  const holder = holderOf(members);
  const radio =
    first.getAttribute('role') === 'radio' ||
    native(first).type === 'radio' ||
    first instanceof HTMLButtonElement;
  const asked =
    questionOf(first).group ||
    askedBefore(members) ||
    (holder ? (holder.getAttribute('role') === 'radiogroup' ? '' : textBefore(holder)) : '');
  const options = members.map((member) => ({
    id: ids.idOf(member),
    label: questionOf(member).label,
    // A box with no value of its own holds the browser's "on": its words say what it is.
    value:
      member instanceof HTMLInputElement && (radio || member.hasAttribute('value'))
        ? member.value
        : questionOf(member).label,
    chosen:
      member instanceof HTMLInputElement
        ? member.checked
        : flag(member, 'aria-checked') || flag(member, 'aria-pressed'),
  }));
  const chosen = options.filter((option) => option.chosen).map((option) => option.label);
  const group = first.closest('[role="radiogroup"]');
  return {
    id: ids.idOf(first),
    kind: radio ? 'choice' : 'checkboxes',
    label: unmarked(asked),
    group: '',
    hint: questionOf(first).hint,
    value: radio ? (chosen[0] ?? '') : chosen,
    options,
    required:
      isMarked(asked) ||
      members.some((member) => native(member).required === true || flag(member, 'aria-required')) ||
      (group !== null && flag(group, 'aria-required')) ||
      starDrawn(first, members),
    locked: members.every(locked),
    limits: {},
    ...byDefault(members),
  };
}

function loneField(element: Element, id: string, seen: ReadonlySet<Element>): Field {
  const asked = questionOf(element);
  // A control with no question of its own that a person can see answers its group's: a file
  // input whose only label is its button's hidden word ("Attach"), in a group "Resume/CV", as
  // Greenhouse's newer form has it (measured 2026-12-01).
  const question = asked.label === '' ? { ...asked, label: asked.group, group: '' } : asked;
  const kind = kindOf(element);
  const options = optionsOf(element);
  return {
    id,
    kind,
    label: unmarked(question.label),
    group: question.group,
    hint: question.hint,
    value: valueOf(element, kind, options),
    options,
    required:
      isMarked(question.label) ||
      native(element).required === true ||
      flag(element, 'aria-required') ||
      starDrawn(element) ||
      sentRequired(element, kind, seen),
    locked: locked(element),
    limits: limitsOf(element),
    ...byDefault([element]),
  };
}

/**
 * A radio group of one: an acknowledgement, not a choice between answers, as Ashby asks a consent
 * (a question, "I understand the information I submit will be used…", and one radio, "I have
 * read and acknowledge…"). It's a lone box, asked by the group's question with the radio's own
 * words as its hint, so a card asks it and only the person's press ticks it; a run never does.
 */
function acknowledgement(radio: HTMLInputElement, id: string): Field {
  const question = questionOf(radio);
  return {
    id,
    kind: 'checkbox',
    label: unmarked(question.group),
    group: '',
    hint: [question.label, question.hint].filter((words) => words !== '').join(' '),
    value: radio.checked,
    options: [],
    required: isMarked(question.group) || radio.required || starDrawn(radio, [radio]),
    locked: locked(radio),
    limits: {},
    ...byDefault([radio]),
  };
}

/**
 * Whether a group is one radio button under a question of its own, named as the measured one is.
 * A radio with no name is a group of one whatever it's beside, so unnamed "Yes" and "No" radios
 * aren't two boxes.
 */
const isLoneRadio = (members: readonly Element[]): members is [HTMLInputElement] =>
  members.length === 1 &&
  members[0] instanceof HTMLInputElement &&
  members[0].type === 'radio' &&
  members[0].name !== '' &&
  questionOf(members[0]).group !== '';

/**
 * The form under `root` as fields, in the order a person sees them (controls.ts): each lone
 * control a field, and each group of radio buttons, or of checkboxes sharing a name, one field at
 * its first member's place. Reading writes nothing to the page.
 */
export function snapshotOf(root: Document | Element, ids: ElementIds): Field[] {
  const top = root instanceof Document ? root.documentElement : root;
  const fields: Field[] = [];
  const grouped = new Set<Element>();
  const controls = controlsOf(root, ids);
  // A group's members are only the ones a person can see, like every control.
  const seenControls = new Set(controls.map(({ element }) => element));
  const add = (field: Field, control: Element) =>
    fields.push({ ...field, ...entryAround(control) });
  for (const { id, element } of controls) {
    if (grouped.has(element)) continue;
    const members = groupOf(element, top, seenControls)?.filter((member) =>
      seenControls.has(member),
    );
    if (members === undefined) {
      add(loneField(element, id, seenControls), element);
      continue;
    }
    for (const member of members) grouped.add(member);
    add(isLoneRadio(members) ? acknowledgement(members[0], id) : groupField(members, ids), element);
  }
  return fields;
}
