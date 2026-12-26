import { z } from 'zod';
import { NOT_TICKED, oneLine } from './view';

/*
 * The auto-apply agent's one action a turn (SPEC 3): the model points at an element by
 * its short ID, never a selector, and code checks every call before it's done. A call that isn't
 * a known action, or names what isn't there, becomes a harmless wait, and the model is told why.
 */

/** A field on the page the run stopped for the person to answer: its ID, and the form's words. */
export interface AskedField {
  id: string;
  words: string;
}

/** A question they were asked and left empty: its ID where it's on the page the run is on now. */
export interface LeftEmpty {
  id?: string;
  words: string;
}

/** What the model sees of one element it may act on. */
export interface AgentElement {
  /** Its short ID on this page, such as `e12`. */
  id: string;
  /** What it is: a field's kind ("text", "select", "combobox", "checkbox"…), "button" or "link". */
  role: string;
  /** What it says, or asks. */
  label: string;
  /** What it holds now, where it holds something. */
  value?: string;
  /** The choices it offers, where it's a list or a group. */
  options?: readonly string[];
  /** The person couldn't change it either. */
  locked?: boolean;
  /** The form asks that it's answered: for the run to know what a form still needs. */
  required?: boolean;
  /**
   * A question fillfree never guesses (SPEC 2.4): only the person answers it, or their saved
   * answer does, or code from what fillfree knows (where it found the job, the resume's dates),
   * so no fill or click of the model's goes in. An assessment too, which only the person does,
   * and a button or a link that starts one.
   */
  guarded?: boolean;
  /**
   * One of those with no answer from code, still unanswered and the person's to answer: not locked,
   * holding nothing, an unticked box included, as the plan has it. A run hands the application
   * over before a submit while one is (SPEC 2.4).
   */
  theirs?: boolean;
  /**
   * A question whose answer is the person's alone (`PRIVATE_TOPICS`): the model is shown it, its
   * choices and whether it's answered, never what it holds.
   */
  withheld?: boolean;
  /** A button that sends the application: pressed by the agent only as its policy allows. */
  submits?: boolean;
  /** A field or a submit in a form beside the application's, a newsletter's or a search. */
  apart?: boolean;
  /**
   * A field holding nothing, or a box unticked, where that's the answer: the "To" of the job
   * they're in, a past one's "I currently work here". No one is asked for it, and no fill or click
   * of the model's goes in.
   */
  answered?: boolean;
  /**
   * Holds an answer code wouldn't have put there from the person's profile and saved answers:
   * words typed (a draft of the model's, or anything else), or a choice a model could have made,
   * but for a box agreeing to the employer's terms. The name is from when only words held it.
   * Auto-submit never sends one: it waits for the person in "ready to submit" (SPEC 2.4).
   */
  newWords?: boolean;
  /**
   * An assessment's field, or the button that starts one: the model is shown only that it's
   * there and the person's, with no words of its question, its answer or its button (SPEC 2.4).
   */
  assessment?: boolean;
  /** Where what a field holds came from, where it holds an answer and the person could change it. */
  came?: Came;
}

/**
 * Where an answer came from (SPEC 2.4: "every answer shows which entry it came from"): what code
 * would put there from their profile, "answer once" (`saved`), an answer they kept from a form,
 * with the company it was for where its words named one, or where fillfree found the job. Else
 * it's new: a draft or a choice of the model's, or anything else typed or chosen.
 */
export interface Came {
  from: 'new' | 'profile' | 'saved' | 'kept' | 'job';
  company?: string;
}

/** Roles that are pressed, never filled. */
const PRESSED = new Set(['button', 'link']);

/** Whether an element is a field holding nothing, a box unticked included. */
export const isEmpty = ({ role, value }: AgentElement): boolean =>
  !PRESSED.has(role) && (value === undefined || value === '' || value === NOT_TICKED);

/**
 * Whether a field is no question for anyone: one whose answer is that it holds nothing, or one
 * beside the application that its page doesn't mark as needed. Never one only the person can
 * answer, or an assessment: they're asked those wherever they are, so what they leave counts.
 */
export const isAside = ({ answered, apart, required, theirs, assessment }: AgentElement): boolean =>
  answered === true ||
  (apart === true && required !== true && theirs !== true && assessment !== true);

const Id = z.string().regex(/^e\d+$/);

/** The short, fixed list of what the model may do, one a turn. */
export const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('click'), id: Id }),
  z.object({ action: z.literal('fill'), id: Id, value: z.string().max(10_000) }),
  /** Every field the model knows on the page in one call, each checked as a single fill is. */
  z.object({
    action: z.literal('fill_page'),
    fills: z
      .array(z.object({ id: Id, value: z.string().max(10_000) }))
      .min(1)
      .max(50),
  }),
  z.object({ action: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.object({ action: z.literal('go_to'), url: z.string().max(2_000) }),
  /** The fields it needs the person for, by their IDs, and what it would ask them. */
  z.object({
    action: z.literal('ask_user'),
    ids: z.array(Id).max(20),
    question: z.string().min(1).max(500),
  }),
  z.object({ action: z.literal('stop'), reason: z.string().min(1).max(500) }),
]);
export type Action = z.infer<typeof Action>;

/**
 * What the model answers each turn: one action, inside an object, as every provider's structured
 * output needs an object at its root.
 */
export const Turn = z.object({ step: Action });

/** A fill code refused, and why, said to the model on its next turn. */
export interface Refused {
  id: string;
  why: string;
}

/**
 * An action code allows, or why it's a wait instead, said to the model on its next turn. A page's
 * fills are each checked as a single fill is: those refused are said, and the rest go in.
 */
export type Checked =
  | { ok: true; action: Action; refused?: readonly Refused[] }
  /**
   * Not done, with why. `handOver` is a button or a link the person's to press, one that starts an
   * assessment, which the model tried to press: the way on is theirs (SPEC 2.4).
   */
  | { ok: false; why: string; handOver?: AgentElement };

/**
 * The whole choice a value cut short in the model's view stands for: one ending in "…" is the one
 * choice whose words start with it, and none where none does or several do.
 */
function choiceCut(options: readonly string[], value: string): string | undefined {
  if (!value.endsWith('…')) return undefined;
  const start = oneLine(value.slice(0, -1));
  const [only, ...more] = options.filter((option) => oneLine(option).startsWith(start));
  return more.length === 0 ? only : undefined;
}

/** A web address, or nothing where the words aren't one (a `javascript:` link isn't). */
function webAddress(words: string): URL | undefined {
  try {
    const url = new URL(words);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** An element the model may act on, or why not. */
function actOn(
  id: string,
  elements: readonly AgentElement[],
): { ok: true; element: AgentElement } | { ok: false; why: string } {
  const element = elements.find((each) => each.id === id);
  if (element === undefined) return { ok: false, why: `There is no ${id} on this page.` };
  if (element.locked === true) return { ok: false, why: `${id} can't be changed.` };
  if (element.answered === true) {
    return { ok: false, why: `${id} is answered as it is: leave it so.` };
  }
  if (element.guarded === true) {
    return {
      ok: false,
      why: PRESSED.has(element.role)
        ? `${id} starts an assessment: it's the person's to do.`
        : `${id} is the person's to answer: fillfree never answers it.`,
    };
  }
  return { ok: true, element };
}

/** One fill as code allows it, with the whole choice a cut one stands for, or why not. */
function fillOf(
  id: string,
  value: string,
  elements: readonly AgentElement[],
): { ok: true; value: string } | { ok: false; why: string } {
  const found = actOn(id, elements);
  if (!found.ok) return found;
  const { role, options = [] } = found.element;
  if (PRESSED.has(role)) return { ok: false, why: `${id} is a ${role}: it's clicked, not filled.` };
  if (options.length === 0 || options.includes(value)) return { ok: true, value };
  const choice = choiceCut(options, value);
  return choice === undefined
    ? { ok: false, why: `"${value}" is not one of ${id}'s choices.` }
    : { ok: true, value: choice };
}

/**
 * Checks what the model answered against the page as it is: a known action, naming an element
 * that's there, that can be changed and isn't the person's alone, filled only where it's a field,
 * with one of its choices where it offers them, and going only to a web address. Anything else is
 * a wait, with why. A page's fills are each checked as one is: those refused are said, the rest
 * go in, and a page none of whose fills can go in is a wait.
 */
export function checked(answer: unknown, elements: readonly AgentElement[]): Checked {
  const parsed = Turn.safeParse(answer);
  if (!parsed.success) return { ok: false, why: 'That answer was not one of the actions.' };
  const action = parsed.data.step;
  switch (action.action) {
    case 'go_to':
      return webAddress(action.url) === undefined
        ? { ok: false, why: `${action.url} is not a web address.` }
        : { ok: true, action };
    case 'click': {
      const found = actOn(action.id, elements);
      if (found.ok) return { ok: true, action };
      const element = elements.find(({ id }) => id === action.id);
      return element?.guarded === true && PRESSED.has(element.role)
        ? { ...found, handOver: element }
        : found;
    }
    case 'fill': {
      const fill = fillOf(action.id, action.value, elements);
      return fill.ok ? { ok: true, action: { ...action, value: fill.value } } : fill;
    }
    case 'fill_page': {
      const fills: { id: string; value: string }[] = [];
      const refused: Refused[] = [];
      for (const { id, value } of action.fills) {
        const fill = fillOf(id, value, elements);
        if (fill.ok) fills.push({ id, value: fill.value });
        else refused.push({ id, why: fill.why });
      }
      if (fills.length === 0) {
        return { ok: false, why: refused.map(({ id, why }) => `${id}: ${why}`).join(' ') };
      }
      return { ok: true, action: { action: 'fill_page', fills }, refused };
    }
    case 'scroll':
    case 'ask_user':
    case 'stop':
      return { ok: true, action };
  }
}
