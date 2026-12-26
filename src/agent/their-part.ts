import { isEmpty, type Action, type AgentElement, type AskedField, type LeftEmpty } from './action';
import type { Ending, Remembered } from './loop';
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

/** Forgets what they were asked, for another application. */
export function forgetAsked(remembered: Remembered): void {
  delete remembered.askedOf;
  delete remembered.leftOf;
  delete remembered.unreadOf;
}

/**
 * Lets a run started afresh ask again what they were asked and left empty. It's not known answered
 * until its page is read, so where they've gone on from that, the application stays theirs to send.
 */
export function askAfresh(remembered: Remembered): void {
  const { leftOf = [], unreadOf = [] } = remembered;
  forgetAsked(remembered);
  remembered.unreadOf = [...new Set([...unreadOf, ...leftOf])];
}

/** How a question with no words is remembered: by its ID, which says nothing on another page. */
const NO_WORDS = /^e\d+$/u;

/** Words on a button that sends an application, where a search's says others. */
const SENDS_ONE = /\b(submit|apply|send|finish|complete)\b/iu;

/**
 * The button that sends the form on the page, pressable or not: the last there is, as it's at a
 * form's end, one that says it sends before one that doesn't. Nothing where none does but a form's
 * beside it (`apart`), or where nothing says the form is an application, as a careers page's
 * search has a submit of its own.
 */
export function submitOf(elements: readonly AgentElement[]): AgentElement | undefined {
  const sending = elements.filter(({ submits, apart }) => submits === true && apart !== true);
  const buttons = sending.filter(({ role }) => role === 'button');
  const own = buttons.length > 0 ? buttons : sending;
  const holdsTheirs = elements.some(({ came }) => came !== undefined);
  return (
    own.findLast(({ label }) => SENDS_ONE.test(label)) ?? (holdsTheirs ? own.at(-1) : undefined)
  );
}

/** What the person was asked in the runs on an application, and what's still theirs on a page. */
export function theirPart(remembered: Remembered) {
  const asked = (name: string) => (remembered.askedOf ?? []).includes(name);
  /** An assessment too: they're told of each as it's found, before the model is asked anything. */
  const wasAsked = (each: AgentElement) =>
    each.assessment === true || asked(askedAs(askedOf(each)));
  /** Only they can answer it, and no run has asked them. */
  const isTheirs = (each: AgentElement) => each.theirs === true && !wasAsked(each);
  const isNeeded = (each: AgentElement) =>
    each.required === true && each.locked !== true && isEmpty(each) && !wasAsked(each);

  /** Remembers these as theirs on a page the run hands them, until a run reads it again. */
  const notRead = (names: readonly string[]) => {
    remembered.unreadOf = [...new Set([...(remembered.unreadOf ?? []), ...names])];
  };

  /** Stops for the person on these, and for none of them again; nothing where there's none. */
  const ask = (
    [first, ...rest]: readonly AskedField[],
    elements: readonly AgentElement[],
  ): Ending | undefined => {
    if (first === undefined) return undefined;
    const fields = [first, ...rest] as const;
    const names = fields.map((field) => nameOf(field, elements));
    remembered.askedOf = [...new Set([...(remembered.askedOf ?? []), ...names])];
    notRead(names);
    return { why: 'asked', ask: { fields } };
  };

  const leftHere = (elements: readonly AgentElement[]) =>
    elements.filter((each) => each.locked !== true && isEmpty(each) && wasAsked(each)).map(askedOf);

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

  const ready = (submit: AgentElement, empty: readonly LeftEmpty[]): Ending => {
    const action: Action = { action: 'click', id: submit.id };
    const pause = { why: 'ready-to-submit', action } as const;
    return {
      why: 'paused',
      pause: empty.length === 0 ? pause : { ...pause, left: empty },
      element: submit,
    };
  };

  return {
    /**
     * Remembers what's theirs on the page a run ends at that no run has asked them, and its
     * assessments but those known left empty: they may go on from it by hand. What they were
     * asked is remembered already.
     */
    handOver: (elements: readonly AgentElement[]) => {
      const known = remembered.leftOf ?? [];
      const names = elements
        .filter((each) => each.locked !== true && (isTheirs(each) || each.assessment === true))
        .map((each) => askedAs(askedOf(each)))
        .filter((each) => !known.includes(each));
      if (names.length > 0) notRead(names);
    },
    /** Remembers what's left empty of what they were asked, and what's read, as the page is. */
    note: (elements: readonly AgentElement[]) => {
      const now = [...leftBefore(elements), ...leftHere(elements).map(askedAs)];
      if (now.length > 0 || remembered.leftOf !== undefined) remembered.leftOf = now;
      if (remembered.unreadOf !== undefined)
        remembered.unreadOf = elsewhere(remembered.unreadOf, elements);
    },
    /**
     * The stop for what the page's own reading says only they can answer, and with it whatever
     * else there is theirs, in the page's order: one stop, not a second at the form's end.
     */
    stopFor: (
      fields: readonly AskedField[],
      elements: readonly AgentElement[],
    ): Ending | undefined => {
      const unasked = fields.filter((field) => !asked(nameOf(field, elements)));
      if (unasked.length === 0) return undefined;
      const named = new Set(unasked.map(({ id }) => id));
      const also = elements.filter((each) => isTheirs(each) && !named.has(each.id)).map(askedOf);
      const at = new Map(elements.map(({ id }, index) => [id, index]));
      return ask(
        [...unasked, ...also].sort((one, other) => (at.get(one.id) ?? 0) - (at.get(other.id) ?? 0)),
        elements,
      );
    },
    /**
     * What the model's ask of the person asks: the fields it named that are on the page, with
     * what's theirs alone there, so they're asked it all at one stop; its own words, where it
     * named none; or, by their IDs, the ones it named, where they've been asked every one. One
     * they left empty is one they skipped, but where the form won't go on without it: a page with
     * no submit is a step before the last.
     */
    askOf: (
      { ids, question }: Extract<Action, { action: 'ask_user' }>,
      elements: readonly AgentElement[],
    ): Ending | { asked: string[] } => {
      const named = elements.filter(({ id }) => ids.includes(id));
      if (named.length === 0) return { why: 'asked', ask: { said: question } };
      const atSubmit = submitOf(elements) !== undefined;
      const over = (each: AgentElement) =>
        atSubmit
          ? wasAsked(each)
          : asked(askedAs(askedOf(each))) && isEmpty(each) && each.required !== true;
      const wanted = named.filter((each) => !over(each));
      const stop =
        wanted.length === 0
          ? []
          : elements.filter((each) => wanted.includes(each) || isTheirs(each));
      return ask(stop.map(askedOf), elements) ?? { asked: named.map(({ id }) => id) };
    },
    /**
     * How the run ends where the model presses a submit, before the policy has its say: it asks
     * what's theirs, and where that's the form's own submit, or says it sends one, what the form
     * still needs. Where they've left any of it empty, or went on by hand from a step they were
     * asked on, so nothing says they answered there, the submit is theirs. Nothing with every
     * answer in.
     */
    beforeSubmit: (submit: AgentElement, elements: readonly AgentElement[]): Ending | undefined => {
      const itsOwn = submitOf(elements)?.id === submit.id || SENDS_ONE.test(submit.label);
      const wanted = elements.filter((each) => isTheirs(each) || (itsOwn && isNeeded(each)));
      const empty = left(elements);
      const known = empty.length === 0 && (remembered.unreadOf ?? []).length === 0;
      return ask(wanted.map(askedOf), elements) ?? (known ? undefined : ready(submit, empty));
    },
    /**
     * How the run ends where the page is at its form's end, though the model stopped or can't go
     * on: it asks the person what the form still needs, once, and with all of that answered or
     * skipped, it's ready for them to submit. Nothing where the form goes on past this page, or
     * its submit can't be pressed yet.
     */
    end: (elements: readonly AgentElement[]): Ending | undefined => {
      const submit = submitOf(elements);
      if (submit === undefined) return undefined;
      const wanted = elements.filter((each) => isTheirs(each) || isNeeded(each));
      return (
        ask(wanted.map(askedOf), elements) ??
        (submit.locked === true ? undefined : ready(submit, left(elements)))
      );
    },
  };
}
