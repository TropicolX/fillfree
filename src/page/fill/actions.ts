import { assessmentStartedBy } from '../../questions/assessment';
import { isLinkedIn } from '../layer/layer';
import { isControl } from '../snapshot/controls';
import { snapshotOf } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { around, rendered } from '../snapshot/rendered';
import { shown } from '../snapshot/shown';
import { nameOf } from './adds';
import { locked, type FillResult } from './basics';

/*
 * The buttons and links the auto-apply agent may press on a page, read and pressed by fillfree's
 * script there. Each is named by its short ID, as the agent names everything; the
 * agent's policy decides whether one is pressed (src/agent/policy.ts).
 */

/** A button or link the agent may press. */
export interface PageAction {
  id: string;
  role: 'button' | 'link';
  /** Its name, as a person using a screen reader hears it. */
  label: string;
  /** Whether a person couldn't press it either: a submit the form holds back until it's done. */
  locked: boolean;
  /**
   * Whether pressing it may send the application. Read wide on purpose: a submit taken for
   * something else would be pressed outside the agent's policy, where anything taken for a
   * submit only stops the run for the person.
   */
  submits: boolean;
  /**
   * One that may send, in a form of its own beside the application's: a newsletter's in the page's
   * footer, a site's search. Or any in a notice of cookies. Never the application's submit
   * (`applicationsForm`).
   */
  apart?: true;
}

/** Where a button changes what's shown, not the form. */
const NOT_THE_FORM = '[role="toolbar"], [role="menubar"], [role="menu"], [role="tablist"], nav';
/** Words that send an application, on a button or a link. */
const SENDS = /\b(submit|send|finish|complete)\b/i;
/** "Apply" sends an application from its form or after its questions, and opens one before them. */
const APPLIES = /\bapply\b/i;
/** The whole of what a button says when it only moves a form of several steps on, or back. */
const A_STEP = /^(next|continue|save and continue|review|back|previous)( step)?$/i;
/** The same, where the button moves the form on, to its next step. */
const A_STEP_ON = /^(next|continue|save and continue|review)( step)?$/i;
/** A link's words that move an application on, where it isn't in a form or a dialog. */
const MOVES_ON = /\b(apply|continue|next)\b/i;
const IN_THE_FORM = 'form, [role="dialog"], dialog';
/** The boxes a notice over the page is drawn in. */
const OVER_THE_PAGE = '[role="dialog"], [role="alertdialog"], dialog';
/** A button's words that an application has, and no notice of cookies. */
const NO_NOTICES =
  /\bapplication\b|^(submit|send|finish|complete|next|save and continue|review)( step)?$/i;
/** Where a page keeps what's the site's own: its search, its menu, its footer's newsletter. */
const THE_SITES = 'header, footer, nav, search, [role="search"]';
/**
 * How far up a question's own button sits from the box it shares with the question's control:
 * measured on real Greenhouse forms, a list's toggle is 2 up and a file field's "Enter manually"
 * 3.
 */
const BOX_UP = 3;

const isButtonLike = (element: Element) =>
  element instanceof HTMLButtonElement ||
  (element instanceof HTMLInputElement && ['submit', 'button', 'image'].includes(element.type)) ||
  element.getAttribute('role') === 'button';

const isLink = (element: Element) =>
  (element instanceof HTMLAnchorElement && element.hasAttribute('href')) ||
  element.getAttribute('role') === 'link';

/**
 * An input's name where it's a button, as a screen reader hears it: its label, its value, its
 * alternative text, or else the words the browser draws on a submit with no value ("Submit"),
 * which an image button is too.
 */
const inputName = (input: HTMLInputElement) =>
  [nameOf(input), input.value, input.alt, input.type === 'button' ? '' : 'Submit']
    .map((words) => words.replace(/\s+/g, ' ').trim())
    .find((words) => words !== '') ?? '';

/** Whether pressing a button sends the form it's in, as a submit button does. */
function sendsItsForm(element: Element): boolean {
  if (element instanceof HTMLButtonElement)
    return element.type === 'submit' && element.form !== null;
  return element instanceof HTMLInputElement && element.type !== 'button' && element.form !== null;
}

/** A button's or a link's name, as a person using a screen reader hears it. */
const labelOf = (element: Element) =>
  element instanceof HTMLInputElement ? inputName(element) : nameOf(element);

/** Those that pass, or all of them where none does. */
function preferring<T>(all: readonly T[], passes: (each: T) => boolean): readonly T[] {
  const passing = all.filter(passes);
  return passing.length > 0 ? passing : all;
}

const inTheSites = (element: Element) => around(element, THE_SITES) !== null;

/** Whether a button's words send an application, or move it a step on. */
function sendsOrGoesOn(button: Element): boolean {
  const label = labelOf(button);
  return SENDS.test(label) || APPLIES.test(label) || A_STEP_ON.test(label);
}

const isTick = (control: Element) =>
  (control instanceof HTMLInputElement && control.type === 'checkbox') ||
  ['checkbox', 'switch'].includes(control.getAttribute('role') ?? '');

/**
 * Where "cookie" doesn't make a dialog a notice of them: a policy's name, in a link to it or a box
 * to tick that agrees to it, and code, which no one reads.
 */
const NOT_SAID_IN =
  'label, a, button, [role="link"], [role="button"], script, style, noscript, template';

/** Whether an element's own words, or the name it's given, say "cookie", as most languages do. */
const saysCookie = (element: Element) =>
  (/cookie/i.test(element.getAttribute('aria-label') ?? '') ||
    [...element.childNodes].some((node) => node instanceof Text && /cookie/i.test(node.data))) &&
  around(element, NOT_SAID_IN) === null;

/**
 * Whether a dialog is a notice of cookies: it says so, and all a person sees it ask is ticks, or
 * nothing, as where it's closed. An application's own can say it too, so never one that asks for a
 * single tick, has a button only an application has, or keeps more to fill in out of sight, as its
 * earlier steps, than the one search a notice has for its partners. On a page titled with the word,
 * it's the employer's name or the job's, and tells nothing.
 */
function isNotice(dialog: Element): boolean {
  if (/cookie/i.test(dialog.ownerDocument.title)) return false;
  const inside = [...rendered(dialog)];
  if (!saysCookie(dialog) && !inside.some(saysCookie)) return false;
  if (inside.filter((each) => isControl(each) && !isTick(each)).length > 1) return false;
  const seen = inside.filter((each) => (isControl(each) || isButtonLike(each)) && shown(each));
  const asked = seen.filter(isControl);
  if (asked.length === 1 || !asked.every(isTick)) return false;
  return !seen.some((each) => !isControl(each) && NO_NOTICES.test(labelOf(each)));
}

/**
 * Which of a page's elements are in a notice of cookies (`isNotice`), each notice looked at once
 * however many ask of it. None are where nothing else on the page asks, sends or goes on: that may
 * be the application after all.
 */
function noticesOn(elements: readonly Element[]): (element: Element) => boolean {
  const known = new Map<Element, boolean>();
  const inOne = (element: Element) => {
    const dialog = around(element, OVER_THE_PAGE);
    if (dialog === null) return false;
    const is = known.get(dialog) ?? isNotice(dialog);
    known.set(dialog, is);
    return is;
  };
  const isTheirs = (each: Element) =>
    isControl(each) || (isButtonLike(each) && sendsOrGoesOn(each));
  const beside = elements.some((each) => isTheirs(each) && !inTheSites(each) && !inOne(each));
  return beside ? inOne : () => false;
}

/**
 * The application's form, where the page has others beside it: never a notice of cookies, or one
 * the site keeps for itself, then one whose button says it sends an application or moves it a step
 * on, and of those the one with the most to answer, the first where two have as many. None where
 * that's what the page has in no form at all.
 */
function applicationsForm(
  elements: readonly Element[],
  isNoticed: (element: Element) => boolean,
): Element | null {
  const asking = elements.filter((element) => isControl(element) && !isNoticed(element));
  const controls = preferring(asking, (element) => !inTheSites(element));
  const held = new Map<Element | null, number>();
  for (const control of controls) {
    const form = around(control, 'form');
    held.set(form, (held.get(form) ?? 0) + 1);
  }
  const saying = new Set<Element | null>();
  for (const element of elements.filter(isButtonLike)) {
    if (!sendsOrGoesOn(element) || isNoticed(element)) continue;
    // One named to a form it's outside of is that form's. One alone in a form is the page's.
    const named = element instanceof HTMLButtonElement ? element.form : null;
    const form = named ?? around(element, 'form');
    saying.add(held.has(form) ? form : null);
  }
  const forms = preferring([...held], ([form]) => saying.has(form));
  const most = Math.max(...forms.map(([, count]) => count));
  return forms.find(([, count]) => count === most)?.[0] ?? null;
}

/**
 * Which of a page's controls aren't the application's: those in a notice of cookies (`noticesOn`)
 * or a form beside it (`applicationsForm`), and those in no form where the site keeps its own,
 * unless every one on the page is there.
 */
export function besideTheApplication(root: Document | Element): (control: Element) => boolean {
  const elements = [...rendered(root instanceof Document ? root.documentElement : root)];
  const isNoticed = noticesOn(elements);
  const main = applicationsForm(elements, isNoticed);
  const own = new Set(preferring(elements.filter(isControl), (control) => !inTheSites(control)));
  return (control) => {
    if (isNoticed(control)) return true;
    const form = around(control, 'form');
    return form === null ? !own.has(control) : form !== main;
  };
}

/**
 * Where in a page's elements an "Apply" in no form sends the application, as nothing but its words
 * tells it from one that opens it: past two questions in no form either, and not ticks alone, as
 * a notice of cookies drawn in no dialog has. Nowhere, where the application is in a form.
 */
function appliesPast(
  root: Element,
  elements: readonly Element[],
  isNoticed: (element: Element) => boolean,
  form: Element | null,
): number {
  if (form !== null) return Infinity;
  // A question can be several controls: a yes or a no, a list and the box typed in to search it.
  const ids = new ElementIds();
  const asked = snapshotOf(root, ids).flatMap(({ id }) => ids.elementOf(id) ?? []);
  const loose = asked.filter(
    (each) => !isNoticed(each) && !inTheSites(each) && around(each, IN_THE_FORM) === null,
  );
  const [second, written] = [loose[1], loose.find((each) => !isTick(each))];
  if (second === undefined || written === undefined) return Infinity;
  return Math.max(elements.indexOf(second), elements.indexOf(written));
}

/**
 * Whether a button is part of one question, not a step of the application: it shares a small box
 * with that question's one control, as a list's own button to open it does ("Toggle flyout", on
 * Greenhouse) or a file field's "Attach". The field is the
 * agent's to fill as a field, so these only crowd its view. A form or a dialog is never such a
 * box, and a box holding two controls is a section's, as "Add another" is.
 */
function partOfAQuestion(element: Element): boolean {
  let box = element.parentElement;
  for (let up = 0; up < BOX_UP && box !== null; up += 1, box = box.parentElement) {
    if (box.matches(IN_THE_FORM)) return false;
    const controls = [...rendered(box)].filter(isControl).length;
    if (controls > 0) return controls === 1;
  }
  return false;
}

/**
 * Whether pressing it may send the application: its words say so, wherever it is ("Submit
 * application", a link too, as a script can send from one); "Apply" inside its form; or it sends
 * its form, unless all it says is a step's word ("Next", "Save and continue"): a form of several
 * steps may send each step, which doesn't send the application. An "Apply" in no form is told by
 * what's before it (`appliesPast`).
 */
function submits(element: Element, label: string, link: boolean): boolean {
  if (SENDS.test(label)) return true;
  if (link) return false;
  if (APPLIES.test(label) && around(element, IN_THE_FORM) !== null) return true;
  return sendsItsForm(element) && !A_STEP.test(label);
}

/**
 * The buttons and links under `root` the agent may press, as a person sees them, in order: not
 * the ones that are part of a question (a list asked as a button, a yes or no asked as two), nor
 * a menu's, a toolbar's or the site's own navigation. A link counts only in a form or a dialog,
 * or where its words move an application on ("Apply for this job", "Continue") or send it, so
 * a page's footer doesn't fill the agent's view.
 */
export function actionsOf(root: Document | Element, ids: ElementIds): PageAction[] {
  const start = root instanceof Document ? root.documentElement : root;
  const elements = [...rendered(start)];
  const isNoticed = noticesOn(elements);
  const main = applicationsForm(elements, isNoticed);
  let past: number | undefined;
  const isPast = (at: number) => at > (past ??= appliesPast(start, elements, isNoticed, main));
  // In a form that has something of its own to answer: a submit alone in one is the form's beside.
  const isApart = (element: Element) => {
    const form = around(element, 'form');
    return form !== null && form !== main && [...rendered(form)].some(isControl);
  };
  return elements.flatMap((element, at): PageAction[] => {
    const link = isLink(element) && !isButtonLike(element);
    if (!link && !isButtonLike(element)) return [];
    // A question's own control (a list asked as a button, a yes or no asked as two) is a field.
    if (isControl(element)) return [];
    if (around(element, NOT_THE_FORM) !== null || !shown(element)) return [];
    const label = labelOf(element);
    if (label === '') return [];
    const away = link && around(element, IN_THE_FORM) === null;
    if (away && !MOVES_ON.test(label) && !SENDS.test(label)) return [];
    const sending = submits(element, label, link) || (!link && APPLIES.test(label) && isPast(at));
    // Never one that may send, or one that moves a step on, though a step holds one question.
    const onward = sending || MOVES_ON.test(label) || A_STEP.test(label);
    if (!onward && partOfAQuestion(element)) return [];
    return [
      {
        id: ids.idOf(element),
        role: link ? 'link' : 'button',
        label,
        locked: locked(element),
        submits: sending,
        ...(isNoticed(element) || (sending && isApart(element)) ? { apart: true } : {}),
      },
    ];
  });
}

/** A button that sends or goes on, as it's read and as it's on the page. */
interface Way {
  action: PageAction;
  element: Element;
}

const isHeld = ({ element }: Way) => around(element, IN_THE_FORM) !== null;
const goesOn = ({ action }: Way) => A_STEP_ON.test(action.label);
const applies = ({ action }: Way) => APPLIES.test(action.label);
/** Whether it may be a submit or open a form, or do neither ("Apply filters"), for all it says. */
const mayOpen = (way: Way) =>
  applies(way) && !(way.action.submits && /^apply( now)?$/i.test(way.action.label));
/**
 * Whether all it says is that it sends the application, as nothing beside one does. A help page's
 * "How do I submit my application?" and another job's "Submit a general application" say more.
 */
const namesIt = ({ action }: Way) =>
  /^(submit|send( in)?|finish|complete)( (my|your|the|this))?( job)? application\W*$/i.test(
    action.label,
  );
/** Whether it says more than a message's "Send", or a newsletter's "Subscribe". */
const tells = (way: Way) =>
  goesOn(way) || /\b(submit|finish|complete|apply|application)\b/i.test(way.action.label);

/**
 * Whether a button goes with one question, as a newsletter's or a code's does, where the page asks
 * more. A tick beside it doesn't count, as a submit is often drawn beside the one that agrees.
 */
function goesWithOne(element: Element, asked: readonly Element[]): boolean {
  let box = element.parentElement;
  for (let up = 0; up < BOX_UP && box !== null; up += 1, box = box.parentElement) {
    const inBox = new Set(rendered(box));
    const its = asked.filter((control) => inBox.has(control));
    const written = its.filter((control) => !isTick(control)).length;
    if (written > 0) return written === 1 && its.length < asked.length;
  }
  return false;
}

/**
 * The buttons of an application that's in no form, as Ashby's and Workday's are, or named to its
 * form from outside it, where none in one says it's an application's. One that says it sends an
 * application is known by that alone. One that says only "Submit" or "Next" is known where the
 * page has no form or dialog it could be in, the site's own aside, and no other that says so, as a
 * list of jobs has a "Next" too. So is one that says only "Apply" after the page's questions. Any
 * other counts as another, as it may be the submit or open a form.
 */
function inNoForm(root: Document | Element, ways: readonly Way[]): readonly Way[] {
  const named = ways.filter(namesIt);
  if (named.length > 0) return named;
  if (ways.some((way) => isHeld(way) && !inTheSites(way.element))) return [];
  const elements = [...rendered(root instanceof Document ? root.documentElement : root)];
  const isNoticed = noticesOn(elements);
  const form = applicationsForm(elements, isNoticed);
  const onlySends = ({ action }: Way) => /^(submit|finish|complete|apply)$/i.test(action.label);
  if (form !== null && !inTheSites(form)) {
    const its = ways.filter(({ element }) => (element as HTMLButtonElement).form === form);
    return its.length === 1 ? its : its.filter((way) => onlySends(way) || goesOn(way));
  }
  const asked = elements.filter(
    (each) => isControl(each) && !isNoticed(each) && !inTheSites(each) && shown(each),
  );
  // An application in a dialog has its button there, though its words aren't ones fillfree knows.
  if (asked.some((each) => around(each, OVER_THE_PAGE) !== null)) return [];
  const only = ways.filter((way) => {
    if (!goesOn(way) && !onlySends(way) && !applies(way)) return false;
    return !inTheSites(way.element) && !goesWithOne(way.element, asked);
  });
  return only.length === 1 && !only.some(mayOpen) ? only : [];
}

/**
 * The way on from a form once the person has done all fillfree asked (DESIGN 7, "The way on, once
 * every card is done"): its submit, or on a form with none, the button to its next step. Read
 * narrow, where `submits` is read wide: only a button in the form or a dialog, one that sends its
 * form before one that only says so, and of those the last, as a form's submit is at its end. Where
 * none of those says it's an application's, one in no form that does comes first (`inNoForm`). A
 * submit held back until the form is done isn't it, and nor is anything else then. Never one of
 * a form beside it, or a notice's (`apart`).
 */
export function wayOn(root: Document | Element, ids: ElementIds): PageAction | undefined {
  const ways = actionsOf(root, ids).flatMap((action): Way[] => {
    const element = ids.elementOf(action.id);
    if (action.role !== 'button' || action.apart === true || element === undefined) return [];
    const way = { action, element };
    return action.submits || goesOn(way) || applies(way) ? [way] : [];
  });
  const held = ways.filter(isHeld);
  const loose = held.some(tells) ? [] : inNoForm(root, ways);
  const its = loose.length > 0 ? loose : held;
  const sends = its.filter(({ action }) => action.submits);
  const own = sends.filter(({ element }) => sendsItsForm(element));
  const last = (own.length > 0 ? own : sends).at(-1);
  if (last !== undefined) return last.action.locked ? undefined : last.action;
  return its.findLast(({ action }) => !action.locked)?.action;
}

/** Where a press can land: a button or a link, or something inside one. */
const PRESSABLE = 'button, input, [role="button"], a[href], [role="link"]';

/**
 * The button or link something on the page is or is inside of, where one can send an application: a
 * menu's, a toolbar's or the site's own navigation never does, as `actionsOf` has it.
 */
function pressedOn(target: Element): Element | undefined {
  const element = target.closest(PRESSABLE);
  if (element === null || !(isButtonLike(element) || isLink(element))) return undefined;
  return around(element, NOT_THE_FORM) === null ? element : undefined;
}

/** Whether something is a button or link that may send, or in one, by itself: see `submits`. */
export function maySend(target: Element): boolean {
  const element = pressedOn(target);
  if (element === undefined) return false;
  const label = labelOf(element);
  return label !== '' && submits(element, label, isLink(element) && !isButtonLike(element));
}

/**
 * Whether a press landed on a button or link that may send the application, as `actionsOf`
 * reads one: the person's own submit, seen as they press it (SPEC 4.11).
 */
export function sendingPress(target: EventTarget | null | undefined): boolean {
  if (!(target instanceof Element)) return false;
  if (maySend(target)) return true;
  const element = pressedOn(target);
  if (element === undefined || !isButtonLike(element) || !APPLIES.test(labelOf(element)))
    return false;
  const page = element.ownerDocument.documentElement;
  const elements = [...rendered(page)];
  const isNoticed = noticesOn(elements);
  const form = applicationsForm(elements, isNoticed);
  return elements.indexOf(element) > appliesPast(page, elements, isNoticed, form);
}

/**
 * Presses a button or link `actionsOf` gives, named by its ID, as a person's click does: done
 * with its name, or why not. Never on LinkedIn, where the agent never works (SPEC 2.4), and never
 * one that starts an assessment, which is the person's to do (also 2.4), whatever asks.
 */
export function pressAction(root: Document | Element, id: string, ids: ElementIds): FillResult {
  const page = root instanceof Document ? root : root.ownerDocument;
  if (isLinkedIn(page.location.hostname)) return { done: false, why: 'refused' };
  const action = actionsOf(root, ids).find((each) => each.id === id);
  const element = ids.elementOf(id);
  if (action === undefined || !(element instanceof HTMLElement))
    return { done: false, why: 'gone' };
  if (action.locked) return { done: false, why: 'locked' };
  if (assessmentStartedBy(action.label) !== undefined) return { done: false, why: 'refused' };
  element.click();
  return { done: true, value: action.label };
}

/** Scrolls the page most of a window's height, as a person would to see more of it. */
export function scrollPage(root: Document | Element, direction: 'up' | 'down'): boolean {
  const view = (root instanceof Document ? root : root.ownerDocument).defaultView;
  if (view === null || isLinkedIn(view.location.hostname)) return false;
  view.scrollBy(0, (direction === 'down' ? 1 : -1) * Math.round(view.innerHeight * 0.8));
  return true;
}
