import {
  isAside,
  isEmpty,
  type Action,
  type AgentElement,
  type AskedField,
  type LeftEmpty,
} from './action';
import type { AtSubmit, Ending, Remembered } from './loop';
import { A_STEP_ON } from '../page/fill/step-words';
import { judged, type Policy } from './policy';
import { shownAs } from './view';

/*
 * The person's part of an application the agent fills: what it asks them, each once, and where the
 * form is up to its submit, which is theirs to press (DESIGN 6, "The end, read from the form").
 * Code reads that from the page, whatever the model says of it, so a run knows when it's done.
 */

/** An element of the page as a stop for the person names it: as the form words it. */
export const askedOf = ({ id, label }: AgentElement): AskedField => ({ id, words: shownAs(label) });

/** What a run remembers a question it stopped for by: the form's words, or its ID with none. */
export const askedAs = ({ id, words }: AskedField): string => (words === '' ? id : words);

/**
 * What a run remembers a question the page named by: its own element's words, which hold its
 * group's too, so it's known again however the page's reading worded it.
 */
function nameOf(field: AskedField, elements: readonly AgentElement[]): string {
  const own = elements.find(({ id }) => id === field.id);
  return askedAs(own === undefined ? field : askedOf(own));
}

/**
 * The words of an application's own question, and of nothing else on its page. Not told by
 * `isAside`, which can change as the page is answered: "To" is a question no more once they say
 * they still work there.
 */
const questionOf = (each: AgentElement): string | undefined => {
  if (each.role === 'button' || each.role === 'link' || each.apart === true) return undefined;
  return askedOf(each).words || undefined;
};
const questionsOn = (elements: readonly AgentElement[]): string[] =>
  elements.map(questionOf).filter((words) => words !== undefined);

/** What a run remembers of what they were asked, as the queue's row keeps it too. */
type Asked = Pick<Remembered, 'askedOf' | 'leftOf' | 'unreadOf' | 'begunOf'>;

/** Forgets what they were asked and where they were, for another application. */
export function forgetAsked(remembered: Asked): void {
  delete remembered.askedOf;
  delete remembered.leftOf;
  delete remembered.unreadOf;
  delete remembered.begunOf;
}

/**
 * Lets a run started afresh ask again what they were asked and left empty. It's not known answered
 * until its page is read, so where they've gone on from that, the application stays theirs to send.
 * The tab may be at another application by then, so nothing says this one's form is open.
 */
export function askAfresh(remembered: Asked): void {
  const { leftOf = [], unreadOf = [] } = remembered;
  forgetAsked(remembered);
  const unread = [...new Set([...unreadOf, ...leftOf])];
  if (unread.length > 0) remembered.unreadOf = unread;
}

/** How a question with no words is remembered: by its ID, which says nothing on another page. */
const NO_WORDS = /^e\d+$/u;

/** Words on a button that sends an application, where a search's says others. */
const SENDS_ONE = /\b(submit|apply|send|finish|complete)\b/iu;
/** The whole of what a button says that sends the application, and does nothing else. */
const ONLY_SENDS =
  /^(submit|send|finish|complete)( (my|your|the|this))?( job)?( application)?\W*$/iu;
/** A button that keeps the form for another day, for all it says: "Save and finish later". */
const FOR_LATER = /\blater\b/iu;

/**
 * The button that sends the form on the page, pressable or not: the last there is, as it's at a
 * form's end, one that says it sends before one that doesn't. Nothing where none does but a form's
 * beside it (`apart`) or one that keeps it for later, or where nothing says the form is an
 * application, as a careers page's search has a submit of its own.
 */
export function submitOf(elements: readonly AgentElement[]): AgentElement | undefined {
  const sending = elements.filter(
    ({ submits, apart, label }) => submits === true && apart !== true && !FOR_LATER.test(label),
  );
  const buttons = sending.filter(({ role }) => role === 'button');
  const own = buttons.length > 0 ? buttons : sending;
  const holdsTheirs = elements.some(({ came }) => came !== undefined);
  return (
    own.findLast(({ label }) => SENDS_ONE.test(label)) ?? (holdsTheirs ? own.at(-1) : undefined)
  );
}

/** Words on a button that opens an application, or sends one once it's open. */
const APPLIES = /\bapply\b/iu;

/** Whether it moves the form on to its next step, where it isn't a notice's own "Continue". */
const goesOn = ({ role, label, apart }: AgentElement) =>
  role === 'button' && apart !== true && A_STEP_ON.test(label);

/** Whether it's a form's submit that says so, and no link, "Subscribe" or "Send feedback". */
const saysItSends = ({ role, submits, apart, label }: AgentElement) =>
  role === 'button' && submits === true && apart !== true && ONLY_SENDS.test(label);

/** The application left at its submit for them to press. */
const readyAt = ({ id }: AgentElement) =>
  ({ why: 'ready-to-submit', action: { action: 'click', id } }) as const;

/** A page as the run read it: its address, and what's on it. */
export interface Shown {
  address: string;
  elements: readonly AgentElement[];
}

/**
 * What the person was asked in the runs on an application, and what's still theirs on a page. A
 * run they asked to keep filling (`every`) needs every field of the application answered, the ones
 * the form can do without too.
 */
export function theirPart(remembered: Remembered, policy: Policy, every = false) {
  const asked = (name: string) => (remembered.askedOf ?? []).includes(name);
  /** An assessment too: they're told of each as it's found, before the model is asked anything. */
  const wasAsked = (each: AgentElement) =>
    each.assessment === true || asked(askedAs(askedOf(each)));
  /** Only they can answer it, and no run has asked them. */
  const isTheirs = (each: AgentElement) => each.theirs === true && !wasAsked(each);
  const isNeeded = (each: AgentElement) =>
    (every || each.required === true) &&
    each.locked !== true &&
    !isAside(each) &&
    isEmpty(each) &&
    !wasAsked(each);

  /** Remembers these as theirs on a page the run hands them, until a run reads it again. */
  const notRead = (names: readonly string[]) => {
    remembered.unreadOf = [...new Set([...(remembered.unreadOf ?? []), ...names])];
  };

  const leftHere = (elements: readonly AgentElement[]) =>
    elements
      .filter((each) => each.locked !== true && !isAside(each) && isEmpty(each) && wasAsked(each))
      .map(askedOf);

  /** Those of the questions remembered that aren't on this page: they're on a step gone by. */
  const elsewhere = (names: readonly string[], elements: readonly AgentElement[]) => {
    const here = new Set(elements.map((each) => askedAs(askedOf(each))));
    return names.filter((each) => !here.has(each));
  };

  /** What they were asked on the steps before this page and left empty there. */
  const leftBefore = (elements: readonly AgentElement[]) =>
    elsewhere(remembered.leftOf ?? [], elements);

  /** What they were asked and left empty, on the steps before and here. */
  const left = (elements: readonly AgentElement[]): LeftEmpty[] => [
    ...leftBefore(elements).map((each) => ({ words: NO_WORDS.test(each) ? '' : each })),
    ...leftHere(elements),
  ];

  /** Whether a step before this page had something of theirs on it that isn't known answered. */
  const unread = (elements: readonly AgentElement[]) =>
    elsewhere(remembered.unreadOf ?? [], elements).length > 0;

  /**
   * The submit a stop for these leaves them at, where there's one they could press. None where one
   * of them holds something already: its AI asks them to look at it on the page.
   */
  const atSubmit = (
    fields: readonly AskedField[],
    { address, elements }: Shown,
    reached: boolean,
  ): AtSubmit | undefined => {
    const submit = submitOf(elements);
    if (submit === undefined || submit.locked === true) return undefined;
    const asks = new Set(fields.map(({ id }) => id));
    if (elements.some((each) => asks.has(each.id) && !isEmpty(each))) return undefined;
    const press: Action = { action: 'click', id: submit.id };
    const verdict = judged(press, submit, address, policy, remembered.newWords);
    const pause =
      'pause' in verdict ? verdict.pause : unread(elements) ? readyAt(submit) : undefined;
    return {
      submit,
      ...(pause === undefined ? {} : { pause }),
      reached,
      left: left(elements),
    };
  };

  /**
   * Stops for the person on these, and for none of them again; nothing where there's none. The run
   * has `reached` its end where all that's left of the form is theirs.
   */
  const ask = (
    [first, ...rest]: readonly AskedField[],
    shown: Shown,
    reached: boolean,
  ): Ending | undefined => {
    if (first === undefined) return undefined;
    const fields = [first, ...rest] as const;
    const at = atSubmit(fields, shown, reached);
    const names = fields.map((field) => nameOf(field, shown.elements));
    remembered.askedOf = [...new Set([...(remembered.askedOf ?? []), ...names])];
    notRead(names);
    return { why: 'asked', ask: { fields }, ...(at === undefined ? {} : { atSubmit: at }) };
  };

  /**
   * The page with its "Apply" as a submit, once the form is past the first of its pages to hold an
   * answer: once any question of that one is gone, as a later one can repeat some. In no form, and
   * with fewer than two questions before it, the page alone can't tell it from one that opens an
   * application. Where another button there says it sends, or goes on to a next step, the form ends
   * elsewhere, so it's one beside it (`apart`), and no more pressed for them than any submit.
   */
  const withSubmit = (elements: readonly AgentElement[]): AgentElement[] => {
    const here = new Set(questionsOn(elements));
    const isPast = (remembered.begunOf ?? []).some((words) => !here.has(words));
    if (!isPast) return [...elements];
    const endsElsewhere = elements.some((each) => goesOn(each) || saysItSends(each));
    return elements.map((each) =>
      each.role === 'button' && each.apart !== true && APPLIES.test(each.label)
        ? { ...each, submits: true, ...(endsElsewhere && !each.submits && { apart: true }) }
        : each,
    );
  };

  const ready = (submit: AgentElement, empty: readonly LeftEmpty[]): Ending => ({
    why: 'paused',
    pause: { ...readyAt(submit), ...(empty.length === 0 ? {} : { left: empty }) },
    element: submit,
  });

  return {
    withSubmit,
    /**
     * Remembers, as the page is, what they were asked and left empty, and what's theirs there and
     * open that no run has asked them. That's unread on any page after it, whoever goes on from
     * it: the run, or they themselves by hand. With an assessment they're `untold` of there, its
     * assessments are unread too; once told, one is left empty or it's done.
     */
    note: (elements: readonly AgentElement[], untold: boolean) => {
      const isUntold = (each: AgentElement) => untold && each.assessment === true;
      const told = elements.filter((each) => !isUntold(each));
      const empty = [...leftBefore(elements), ...leftHere(told).map(askedAs)];
      if (empty.length > 0 || remembered.leftOf !== undefined) remembered.leftOf = empty;
      const open = elements.filter(
        (each) => each.locked !== true && (isTheirs(each) || isUntold(each)),
      );
      const names = open.map((each) => askedAs(askedOf(each)));
      const unread = [...elsewhere(remembered.unreadOf ?? [], elements), ...names];
      if (unread.length > 0 || remembered.unreadOf !== undefined) remembered.unreadOf = unread;
      // A job's page can have a list of its own, which holds a choice from the start: that's no
      // answer, as one the form needs is, or one fillfree knew.
      const isAnswered = elements.some(
        (each) =>
          each.came !== undefined &&
          (each.came.from !== 'new' || each.required === true) &&
          questionOf(each) !== undefined,
      );
      if (isAnswered) remembered.begunOf ??= questionsOn(elements);
    },
    /**
     * The stop for what the page's own reading says only they can answer, and with it whatever
     * else there is theirs, in the page's order: one stop, not a second at the form's end. None
     * for what's no question for anyone (`isAside`).
     */
    stopFor: (fields: readonly AskedField[], shown: Shown): Ending | undefined => {
      const { elements } = shown;
      const aside = new Set(elements.filter(isAside).map(({ id }) => id));
      const unasked = fields.filter(
        (field) => !aside.has(field.id) && !asked(nameOf(field, elements)),
      );
      if (unasked.length === 0) return undefined;
      const named = new Set(unasked.map(({ id }) => id));
      const also = elements.filter((each) => isTheirs(each) && !named.has(each.id)).map(askedOf);
      const at = new Map(elements.map(({ id }, index) => [id, index]));
      const stop = [...unasked, ...also].sort(
        (one, other) => (at.get(one.id) ?? 0) - (at.get(other.id) ?? 0),
      );
      return ask(stop, shown, false);
    },
    /**
     * What the model's ask of the person asks: the fields it named that are on the page, with
     * what's theirs alone there, so they're asked it all at one stop; its own words, where it
     * named none; or, by their IDs, the ones it named, where there's nothing to ask of any: they've
     * been asked it, or it's no question for anyone (`isAside`). One they left empty is one they
     * skipped, but where the form won't go on without it: a page with no submit is a step before
     * the last.
     */
    askOf: (
      { ids, question }: Extract<Action, { action: 'ask_user' }>,
      shown: Shown,
    ): Ending | { asked: string[] } => {
      const { elements } = shown;
      const named = elements.filter(({ id }) => ids.includes(id));
      if (named.length === 0) return { why: 'asked', ask: { said: question } };
      const last = submitOf(elements) !== undefined;
      const over = (each: AgentElement) =>
        isAside(each) ||
        (last
          ? wasAsked(each)
          : asked(askedAs(askedOf(each))) && isEmpty(each) && each.required !== true);
      const wanted = named.filter((each) => !over(each));
      const stop =
        wanted.length === 0
          ? []
          : elements.filter((each) => wanted.includes(each) || isTheirs(each));
      return ask(stop.map(askedOf), shown, false) ?? { asked: named.map(({ id }) => id) };
    },
    /**
     * How the run ends where the model presses a submit, before the policy has its say: it asks
     * what's theirs, and where that's the form's own submit, or says it sends one, what the form
     * still needs. Where they've left any of it empty, or went on by hand from a step they were
     * asked on, so nothing says they answered there, the submit is theirs, as with an assessment
     * here they're not told of. Nothing with every answer in.
     */
    beforeSubmit: (submit: AgentElement, shown: Shown): Ending | undefined => {
      const { elements } = shown;
      const itsOwn = submitOf(elements)?.id === submit.id || SENDS_ONE.test(submit.label);
      const wanted = elements.filter((each) => isTheirs(each) || (itsOwn && isNeeded(each)));
      const empty = left(elements);
      const known = empty.length === 0 && (remembered.unreadOf ?? []).length === 0;
      return ask(wanted.map(askedOf), shown, itsOwn) ?? (known ? undefined : ready(submit, empty));
    },
    /**
     * How the run ends where the page is at its form's end, though the model stopped or can't go
     * on: it asks the person what the form still needs, once, and with all of that answered or
     * skipped, it's ready for them to submit. Nothing where the form goes on past this page, or
     * its submit can't be pressed yet.
     */
    end: (shown: Shown): Ending | undefined => {
      const { elements } = shown;
      const submit = submitOf(elements);
      if (submit === undefined) return undefined;
      const wanted = elements.filter((each) => isTheirs(each) || isNeeded(each));
      return (
        ask(wanted.map(askedOf), shown, true) ??
        (submit.locked === true ? undefined : ready(submit, left(elements)))
      );
    },
    /**
     * Whether the page, read again after the run, is still at its form's end: its submit can be
     * pressed, and nothing has come up since that's theirs or that the form needs.
     */
    stillOver: (elements: readonly AgentElement[]): boolean => {
      const submit = submitOf(withSubmit(elements));
      if (submit === undefined || submit.locked === true) return false;
      return !elements.some((each) => isTheirs(each) || isNeeded(each));
    },
  };
}
