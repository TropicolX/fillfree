import { assessmentStartedBy } from '../../questions/assessment';
import { isLinkedIn } from '../layer/layer';
import { isControl } from '../snapshot/controls';
import type { ElementIds } from '../snapshot/ids';
import { around, boxesRound, rendered } from '../snapshot/rendered';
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
   * footer, a site's search. Never the application's submit (`applicationsForm`).
   */
  apart?: true;
}

/** Where a button changes what's shown, not the form. */
const NOT_THE_FORM = '[role="toolbar"], [role="menubar"], [role="menu"], [role="tablist"], nav';
/** Words that send an application, on a button or a link. */
const SENDS = /\b(submit|send|finish|complete)\b/i;
/** "Apply" sends an application from inside its form, and opens one from a posting. */
const APPLIES = /\bapply\b/i;
/** The whole of what a button says when it only moves a form of several steps on, or back. */
const A_STEP = /^(next|continue|save and continue|review|back|previous)( step)?$/i;
/** The same, where the button moves the form on, to its next step. */
const A_STEP_ON = /^(next|continue|save and continue|review)( step)?$/i;
/** A link's words that move an application on, where it isn't in a form or a dialog. */
const MOVES_ON = /\b(apply|continue|next)\b/i;
/** A button's words that only an application has: a lone "Continue" can be a notice's too. */
const THE_APPLICATIONS = /\bapplication\b|^(next|save and continue|review|back|previous)( step)?$/i;
const DIALOG = '[role="dialog"], dialog';
const IN_THE_FORM = `form, ${DIALOG}`;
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

/** The form an element is in, or else the dialog: an application's, or one over the page. */
const formOf = (element: Element) => around(element, 'form') ?? around(element, DIALOG);

const isTick = (control: Element) =>
  (control instanceof HTMLInputElement && control.type === 'checkbox') ||
  ['checkbox', 'switch'].includes(control.getAttribute('role') ?? '');

/**
 * Whether it's a dialog, or a form in one, that's a notice over the page, as one of cookies: all
 * it asks is ticks, and more than one, as an application's own can ask for one to agree to. Never
 * one in a dialog with a button only an application has (`THE_APPLICATIONS`), which can be outside
 * its form, at the dialog's foot.
 */
function isNotice(form: Element): boolean {
  const dialog = around(form, DIALOG);
  if (dialog === null) return false;
  const isIts = (each: Element) =>
    isButtonLike(each) && THE_APPLICATIONS.test(labelOf(each)) && shown(each);
  if ([...rendered(dialog)].some(isIts)) return false;
  const asked = [...rendered(form)].filter((each) => isControl(each) && shown(each));
  return asked.length > 1 && asked.every(isTick);
}

/** `isNotice` for a page's elements, each form or dialog looked at once however many ask of it. */
function noticesOn(): (form: Element | null) => boolean {
  const known = new Map<Element, boolean>();
  return (form) => {
    if (form === null) return false;
    const is = known.get(form) ?? isNotice(form);
    known.set(form, is);
    return is;
  };
}

/**
 * Whether a person sees any of a form, or a button named to it from outside it: one a page keeps
 * closed until it's asked for has none.
 */
const isOpen = (form: Element | null) =>
  form === null ||
  [...rendered(form), ...(form instanceof HTMLFormElement ? form.elements : [])].some(
    (each) => (isControl(each) || isButtonLike(each)) && shown(each),
  );

/**
 * The application's form, where the page has others beside it, or the dialog it's in: never a
 * notice, one that's closed, or one the site keeps for itself, then one whose button says it sends
 * an application or moves it a step on, and of those the one with the most to answer, on its other
 * steps too, the first where two have as many. None where that's what the page has in neither.
 */
function applicationsForm(
  elements: readonly Element[],
  isNoticed: (form: Element | null) => boolean,
): Element | null {
  const controls = preferring(elements.filter(isControl), (element) => !inTheSites(element));
  const held = new Map<Element | null, number>();
  for (const control of controls) {
    const form = formOf(control);
    held.set(form, (held.get(form) ?? 0) + 1);
  }
  const saying = new Set<Element | null>();
  const steps = new Set<Element | null>();
  for (const element of elements.filter(isButtonLike)) {
    const label = labelOf(element);
    const says = SENDS.test(label) || APPLIES.test(label) || A_STEP_ON.test(label);
    if (!says || !shown(element)) continue;
    // One named to a form it's outside of is that form's. One alone in a form is what's round it:
    // the dialog's, or the form's in the dialog where that's what asks, or else the page's.
    const named = element instanceof HTMLButtonElement ? element.form : null;
    const form = named ?? around(element, 'form');
    const dialog = around(element, DIALOG);
    const inDialog = [...held.keys()].find(
      (each) => each !== null && dialog !== null && around(each, DIALOG) === dialog,
    );
    const its = form !== null && held.has(form) ? form : (inDialog ?? null);
    saying.add(its);
    if (A_STEP_ON.test(label)) steps.add(its);
  }
  const open = preferring([...held], ([form]) => isOpen(form));
  // A step of an application's can be nothing but ticks too, so one that says "Continue" is a
  // notice only beside another that sends or goes on.
  const asking = preferring(open, ([form]) => !isNoticed(form) || steps.has(form));
  const telling = preferring(asking, ([form]) => saying.has(form));
  const forms = preferring(telling, ([form]) => !isNoticed(form));
  const most = Math.max(...forms.map(([, count]) => count));
  return forms.find(([, count]) => count === most)?.[0] ?? null;
}

/**
 * Which of a page's controls aren't the application's: those in a form or a notice beside it
 * (`applicationsForm`), and those in neither where the site keeps its own, unless every one on the
 * page is there.
 */
export function besideTheApplication(root: Document | Element): (control: Element) => boolean {
  const elements = [...rendered(root instanceof Document ? root.documentElement : root)];
  const isNoticed = noticesOn();
  const main = applicationsForm(elements, isNoticed);
  const own = new Set(preferring(elements.filter(isControl), (control) => !inTheSites(control)));
  return (control) => {
    const form = formOf(control);
    if (form !== null && form === main) return false;
    return form?.matches('form') === true || isNoticed(form) || !own.has(control);
  };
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
 * steps may send each step, which doesn't send the application.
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
  const isNoticed = noticesOn();
  const main = applicationsForm(elements, isNoticed);
  // In a form or a notice that has something of its own to answer: a submit alone in one is the
  // form's beside.
  const isApart = (element: Element) => {
    const form = formOf(element);
    if (form === null || form === main || !(form.matches('form') || isNoticed(form))) return false;
    return [...rendered(form)].some(isControl);
  };
  return elements.flatMap((element): PageAction[] => {
    const link = isLink(element) && !isButtonLike(element);
    if (!link && !isButtonLike(element)) return [];
    // A question's own control (a list asked as a button, a yes or no asked as two) is a field.
    if (isControl(element)) return [];
    if (around(element, NOT_THE_FORM) !== null || !shown(element)) return [];
    const label = labelOf(element);
    if (label === '') return [];
    const away = link && around(element, IN_THE_FORM) === null;
    if (away && !MOVES_ON.test(label) && !SENDS.test(label)) return [];
    const sending = submits(element, label, link);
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
        ...(sending && isApart(element) ? { apart: true } : {}),
      },
    ];
  });
}

/** A button that sends or goes on, and what's on the page for it. */
interface Way {
  action: PageAction;
  element: Element;
}

/** What a button says that sends more than a message, as a chat's "Send" doesn't. */
const TELLS = /\b(submit|finish|complete|application)\b/i;
const tells = ({ action }: Way) => TELLS.test(action.label);
const goesOn = ({ action }: Way) => A_STEP_ON.test(action.label);

/** How much a box asks a person who sees it: not its ticks, all a notice of cookies has. */
const askedIn = (box: Element) =>
  [...rendered(box)].filter((each) => isControl(each) && !isTick(each) && shown(each)).length;

/**
 * Whether a button's form or dialog is the application's, and not a message's or a notice's over
 * the page: by what it says, or by asking more than one thing. A step can be nothing but ticks,
 * and then its "Next" tells.
 */
function isInTheApplications(way: Way): boolean {
  const box = formOf(way.element);
  if (box === null || isNotice(box)) return false;
  if (tells(way) || askedIn(box) > 1) return true;
  if (box.matches('form')) return SENDS.test(way.action.label) || goesOn(way);
  return THE_APPLICATIONS.test(way.action.label) && [...rendered(box)].some(isControl);
}

/**
 * Of some buttons, those in the box the most of these questions are nearest to, and how many are:
 * so not the button of one question among them, or a chat's beside them.
 */
function nearestTo(questions: readonly Element[], ways: readonly Way[]) {
  const boxes = ways.map((way) => ({ way, round: new Set(boxesRound(way.element)) }));
  const nearest = new Map<Element, number>();
  for (const question of questions) {
    const near = [...boxesRound(question)].find((box) => boxes.some(({ round }) => round.has(box)));
    if (near !== undefined) nearest.set(near, (nearest.get(near) ?? 0) + 1);
  }
  const [box, most] = [...nearest].reduce<[Element | undefined, number]>(
    (one, other) => (other[1] > one[1] ? other : one),
    [undefined, 0],
  );
  const near = boxes.filter(({ round }) => box !== undefined && round.has(box));
  return { near: near.map(({ way }) => way), most };
}

/**
 * Of the buttons that send or go on, the application's: those in a form or a dialog, where it's in
 * one. An Ashby or a Workday page keeps its questions in neither, and then they're the ones nearest
 * the most of its questions. Where it asks one thing or nothing, as a last step to look it over
 * does, that may be a chat's, so one that says it submits or goes on comes before it.
 */
function byTheQuestions(root: Document | Element, ways: readonly Way[]): readonly Way[] {
  const elements = [...rendered(root instanceof Document ? root.documentElement : root)];
  const form = applicationsForm(elements, noticesOn());
  // Where two are in one each, as a chat over the page is, those in the application's.
  const within = preferring(
    ways.filter(({ element }) => formOf(element) !== null),
    ({ element }) => form !== null && formOf(element) === form,
  );
  const isAll = ways.every(({ element }) => formOf(element) !== null);
  if (isAll || within.some(isInTheApplications)) return within;
  if (form !== null && askedIn(form) > 1) return within;
  const questions = elements.filter(
    (each) => isControl(each) && formOf(each) === null && !inTheSites(each) && shown(each),
  );
  const onThePage = ways.filter(({ element }) => around(element, DIALOG) === null);
  const { near, most } = nearestTo(questions, onThePage);
  if (most > 1 || near.some(tells)) return near;
  const telling = onThePage.filter(
    (way) => (tells(way) || goesOn(way)) && !inTheSites(way.element),
  );
  return [telling, near, within].find((some) => some.length > 0) ?? [];
}

/**
 * The way on from a form once the person has done all fillfree asked (DESIGN 7, "The way on, once
 * every card is done"): its submit, or on a form with none, the button to its next step. Read
 * narrow, where `submits` is read wide: only a button the application's questions are with
 * (`byTheQuestions`), one that sends its form before one that only says so, and of those the last,
 * as a form's submit is at its end. A submit held back until the form is done isn't it, and nor is
 * anything else then. Never one of a form beside it (`apart`).
 */
export function wayOn(root: Document | Element, ids: ElementIds): PageAction | undefined {
  const ways = actionsOf(root, ids).flatMap((action): Way[] => {
    const element = ids.elementOf(action.id);
    if (action.role !== 'button' || action.apart === true || element === undefined) return [];
    return action.submits || A_STEP_ON.test(action.label) ? [{ action, element }] : [];
  });
  const its = byTheQuestions(root, ways);
  const sends = its.filter(({ action }) => action.submits);
  const own = sends.filter(({ element }) => sendsItsForm(element));
  const last = (own.length > 0 ? own : sends).at(-1);
  if (last !== undefined) return last.action.locked ? undefined : last.action;
  return its.findLast(({ action }) => !action.locked)?.action;
}

/** Where a press can land: a button or a link, or something inside one. */
const PRESSABLE = 'button, input, [role="button"], a[href], [role="link"]';

/**
 * Whether a press landed on a button or link that may send the application, as `actionsOf`
 * reads one: the person's own submit, seen as they press it (SPEC 4.11).
 */
export function sendingPress(target: EventTarget | null | undefined): boolean {
  if (!(target instanceof Element)) return false;
  const element = target.closest(PRESSABLE);
  if (element === null || !(isButtonLike(element) || isLink(element))) return false;
  // A menu's, a toolbar's or the site's own navigation never sends it, as `actionsOf` has it.
  if (around(element, NOT_THE_FORM) !== null) return false;
  const label = labelOf(element);
  return label !== '' && submits(element, label, isLink(element) && !isButtonLike(element));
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
