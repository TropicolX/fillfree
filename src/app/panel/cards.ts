import { keptFor, sameAsked, type Kept } from '../../bank/kept';
import { leftoverOf, leftoverSaid, type Leftover } from '../../companies/leftover';
import { isDelicate } from '../../engine/classify';
import {
  asksToChoose,
  codeAlone,
  fit,
  holdsValue,
  isPlaceholder,
  type Fit,
} from '../../engine/fit';
import { keptWords } from '../../engine/kept-words';
import type { Step } from '../../engine/plan';
import { stepsLeft, triesList } from '../../engine/run';
import type { FieldOption } from '../../page/snapshot/fields';
import type { Tone } from '../../writing/write';
import { askedBy, whyLeft } from './run-words';
import { writtenIn } from '../../lib/written-in';

/*
 * The questions a form leaves for the person, as the panel asks them: one card a question, in
 * the form's own words, answered in the panel and put into the form (SPEC 2.3's "one for you"
 * cards, DESIGN 6). Plain code: what a card asks and how it takes its answer, with no screen.
 */

/** The most choices a card offers as buttons: past this they're picked from a list. */
export const MOST_BUTTONS = 8;

/** How a card takes its answer. */
export type Ask =
  /** A few choices, each a button to press. */
  | { with: 'buttons'; choices: readonly FieldOption[] }
  /** Many choices, picked from a list. */
  | { with: 'list'; choices: readonly FieldOption[] }
  /** Words to type: a line, or several, and the most characters the field takes if it says. */
  | { with: 'words'; lines: 'one' | 'several'; type: WordsType; longest?: number }
  /**
   * A list whose choices aren't on the page until it's opened, as every list on Greenhouse: the
   * panel reads them by opening it there, and then it's buttons or a list.
   */
  | { with: 'opening' }
  /**
   * A box that lists only what's typed into it, as Ashby's location box: the person's words are
   * searched in it, and they pick from what it lists. A list of schools without theirs by its
   * name (`school`) is one too: opened, it shows only the first of its thousands.
   */
  | { with: 'search'; school?: string }
  /** A file to choose, where the form asks for one, of the kinds it says it takes if it says. */
  | { with: 'file'; accept?: string }
  /**
   * A box to tick, whose own words are the question: a consent, say. Or a switch to turn on,
   * which the card says in those words.
   */
  | { with: 'tick'; of: 'box' | 'switch' }
  /** Boxes to tick, as many as apply, each one of the form's own. */
  | { with: 'ticks'; choices: readonly FieldOption[] };

/**
 * What a line of words is, so the panel's own box can ask the keyboard for the right keys, or
 * be the browser's own date or month picker.
 */
export type WordsType = 'text' | 'email' | 'tel' | 'url' | 'number' | 'date' | 'month';

/** One question put to the person in the panel. */
export interface Card {
  /** The field's ID on the page, as the reader gave it. */
  id: string;
  /** The form's own words for it. */
  question: string;
  /** What it's part of, where the form groups it under other words: "Address" over "Line 2". */
  about: string;
  /** A line the form sets with the question, if it has one. */
  hint: string;
  /** Why it's the person's, as a short sentence; none where the card's own title says it all. */
  why: string;
  ask: Ask;
  /**
   * What they answered the last time a form asked this, where fillfree kept it (SPEC 4.2): the
   * card shows it for them to use or change. It's never put into a form without that press.
   */
  last?: Last;
  /**
   * The tone their answer can be said again in, on a delicate question asked in a box (SPEC 2.4;
   * DESIGN 6, "A tone for a delicate question"), where their AI writes.
   */
  tone?: Tone;
}

/** An answer kept from an earlier form, as a card offers it. */
export interface Last {
  /** Their words then: what they typed, or what the choice they pressed was called. */
  words: string;
  /** Which of the card's choices says the same, by its place among them, if one does. */
  choice?: number;
  /** Where the words are a story the person just told the story card, not an earlier answer. */
  from?: 'story';
  /** The question an earlier form asked in other words, where their AI matched this one to it. */
  asked?: string;
}

/**
 * An answer kept from an earlier form, to offer on a card: under the question it answered, or,
 * where their AI matched a question here to that one, under this question's words, with the
 * question it answered then (`asked`; DESIGN 7, "Earlier answers to a question asked another
 * way").
 */
export type KeptOffer = Kept & { asked?: string };

/** What cards are made with, beyond the questions themselves. */
export interface Known {
  /** Whether fillfree has the resume's own file, which a card for it says where it hasn't. */
  resumeKept?: boolean;
  /**
   * The whole form, where the steps asked about are only some of it (a question gone back to,
   * asked by itself): whether an answer is kept goes by every field there is.
   */
  form?: readonly Step[];
  /** The answers kept from earlier forms, each offered on the card of the question it answers. */
  kept?: readonly KeptOffer[];
  /** The boxes that list only what's typed into them, by their fields' IDs: searched, not opened. */
  typed?: readonly string[];
  /**
   * The questions asked, by their fields' IDs, where only some of the form's are: those the
   * agent's run stopped for the person on (DESIGN 6, "The agent's stop for the person's answers").
   */
  only?: readonly string[];
}

const WORDS: Partial<Record<Step['field']['kind'], WordsType>> = {
  text: 'text',
  email: 'email',
  tel: 'tel',
  url: 'url',
  number: 'number',
  longText: 'text',
  editable: 'text',
  date: 'date',
  month: 'month',
};

/**
 * How the panel can take a step's answer, or nothing where it can't and the question stays
 * on the page: a time, a week or a date with a time (which nothing fits), a list that takes
 * several choices at once, and a field fillfree tried and the page refused. A list that didn't
 * have what their profile says is asked: they can see what it has.
 */
export function askFor(step: Step, typed: boolean): Ask | undefined {
  const { field } = step;
  if (field.locked) return undefined;
  // The resume or a cover letter, where the form still has none: a file the person chooses.
  if (step.by === 'upload') {
    const { accept } = field.limits;
    return field.kind === 'file' && !holdsValue(field)
      ? { with: 'file', ...(accept === undefined ? {} : { accept }) }
      : undefined;
  }
  if (step.by !== 'person' && step.by !== 'model' && !triesList(step)) return undefined;
  // An assessment is done on the page, by them: nothing of the panel's goes in (SPEC 2.4).
  if (step.by === 'person' && step.why === 'assessment') return undefined;
  // A box or a switch, ticked from its card where it isn't yet.
  if (field.kind === 'checkbox' || field.kind === 'switch') {
    return holdsValue(field)
      ? undefined
      : { with: 'tick', of: field.kind === 'switch' ? 'switch' : 'box' };
  }
  // "Tick all that apply": each box is pressed on the page, so each has to be one read there.
  if (field.kind === 'checkboxes') {
    const choices = field.options;
    return choices.length === 0 || holdsValue(field) || choices.some(({ id }) => id === undefined)
      ? undefined
      : { with: 'ticks', choices };
  }
  if (['select', 'choice', 'listbox', 'combobox'].includes(field.kind)) {
    // "Pick all that apply" asked as a list: one choice from a card would drop the others.
    if (field.limits.multiple === true) return undefined;
    if (triesList(step) && step.fit.school === true) {
      return { with: 'search', school: step.fit.text };
    }
    const choices = field.options.filter((option) => !isPlaceholder(option));
    if (choices.length === 0) {
      // Only a custom list keeps its choices off the page, and only an empty one is opened, or
      // searched where opening it showed nothing.
      if (field.kind !== 'combobox' || holdsValue(field)) return undefined;
      return typed ? { with: 'search' } : { with: 'opening' };
    }
    return { with: choices.length > MOST_BUTTONS ? 'list' : 'buttons', choices };
  }
  const type = WORDS[field.kind];
  if (type === undefined) return undefined;
  // A time, a week or a date with a time is read as a date, and takes none of a date's forms.
  if (
    field.kind === 'date' &&
    ['time', 'week', 'datetime-local'].includes(field.limits.inputType ?? '')
  ) {
    return undefined;
  }
  const longest = field.limits.maxLength;
  return {
    with: 'words',
    lines: field.kind === 'longText' || field.kind === 'editable' ? 'several' : 'one',
    type,
    ...(longest === undefined ? {} : { longest }),
  };
}

/**
 * Said on every card whose answer is kept for the next form that asks the same (DESIGN 6's
 * caption): before it's answered, so the keeping is no surprise.
 */
const KEPT = 'Your answer is saved for next time.';

/*
 * What a button waiting on an answer says under the box when it's pressed before there's one:
 * a disabled button can't say why, and can't be focused to find out (DESIGN 6, "Button states").
 */
/** Under an empty box. */
export const ANSWER_FIRST = 'Write your answer first.';
/** Under a list with nothing picked. */
export const PICK_FIRST = 'Pick one first.';
/** Under a group of boxes with none ticked. */
export const TICK_FIRST = 'Tick one or more first.';
/** Under a search box with nothing typed. */
export const SEARCH_FIRST = 'Type what to search for first.';

/**
 * The words an answer to a step is kept under for the next form that asks the same (SPEC 4.2),
 * or nothing where it isn't kept (`keptWords`): one question's alone, and never a tick's.
 */
export const keptUnder = (step: Step, steps: readonly Step[]): string | undefined =>
  keptWords(
    step.field,
    steps.map(({ field }) => field),
  );

/**
 * What a card says under its answers: why the question is the person's, where its title doesn't
 * say it all, and that the answer is kept, where it is. A file's card says only what choosing it
 * does.
 */
function whyFor(step: Step, resumeKept: boolean, kept: boolean): string {
  if (step.by === 'upload') {
    // The resume is attached by a run where fillfree has its file. Without one, the card says
    // what choosing it here does, the keeping included, before it's chosen.
    return step.topic === 'resume' && !resumeKept
      ? 'fillfree has no file of your resume yet. Choose it here, and fillfree keeps it for the next form too.'
      : '';
  }
  // An open question is theirs for no reason the card's title doesn't give.
  const why = step.by === 'model' ? '' : whyLeft(step);
  return [why, kept ? KEPT : ''].filter(Boolean).join(' ');
}

/**
 * What was answered last time, as a card that asks this way offers it. A choice is told by its
 * words alone, as a question is: "No" then is "no" now, and isn't "No, never". Nothing is
 * offered where a file is asked for: a file is chosen afresh each time.
 */
function lastFor(ask: Ask, kept: KeptOffer | undefined): Last | undefined {
  if (kept === undefined || ask.with === 'file') return undefined;
  if (ask.with === 'tick' || ask.with === 'ticks') return undefined;
  const { words, asked } = kept;
  if (ask.with !== 'buttons' && ask.with !== 'list') {
    return asked === undefined ? { words } : { words, asked };
  }
  const choice = ask.choices.findIndex(({ label }) => sameAsked(label, words));
  return choice === -1 ? { words } : { words, choice };
}

/**
 * The questions left on a form that the panel can ask, in the form's order. What it can't ask
 * stays in the list of what's left (`leftFor`), to be answered on the page. A question an
 * earlier form asked in the same words comes with what was answered then, where that was kept
 * and is this question's alone on this form.
 */
export const cardsFor = (
  steps: readonly Step[],
  { resumeKept = true, form = steps, kept = [], typed = [], only }: Known = {},
): Card[] =>
  stepsLeft(steps).flatMap((step) => {
    if (only !== undefined && !only.includes(step.field.id)) return [];
    const ask = askFor(step, typed.includes(step.field.id));
    if (ask === undefined) return [];
    const { id, label, group, hint } = step.field;
    const under = keptUnder(step, form);
    const last = under === undefined ? undefined : lastFor(ask, keptFor(under, kept));
    return [
      {
        id,
        question: askedBy(step.field),
        about: label !== '' && group !== label ? group : '',
        // A custom list's own "Select…" is often what describes it, and says nothing here.
        hint: asksToChoose(hint) ? '' : hint,
        why: whyFor(step, resumeKept, under !== undefined),
        ask,
        ...(last === undefined ? {} : { last }),
        ...(isDelicate(step.topic) && ask.with === 'words' ? { tone: 'brief and positive' } : {}),
      },
    ];
  });

/**
 * What to put in a step's field for the person's answer: the choice they pressed, or their
 * words as the field takes them. Nothing for words the field can't take: none at all, more
 * than it holds (never cut short), or not a number where it wants one. A choice picked from
 * what a box listed for their `search` goes in by that search: it's typed, and the choice that
 * says the same is taken.
 */
export const fitOf = (
  step: Step,
  answer: string | FieldOption,
  search?: string,
): Fit | undefined =>
  typeof answer === 'string'
    ? fit(step.field, answer)
    : search === undefined
      ? { kind: 'option', option: answer, sure: true }
      : { kind: 'text', text: answer.label, sure: true, search };

/**
 * Whether the panel asks a form's questions on cards now: once a run has had its go, or there's
 * nothing for one to fill, and while the agent's stop holds the form for the questions it
 * stopped on (`held`), whatever the panel's own run has done.
 */
export const dealsCards = ({
  run,
  held,
}: {
  run: { state: string };
  held?: readonly string[] | undefined;
}): boolean => held !== undefined || run.state === 'filled' || run.state === 'nothing';

/**
 * The card the panel shows now: the first question it can ask that isn't set aside (skipped,
 * or refused by the page), or none when every one is answered or set aside.
 */
export const cardNow = (
  steps: readonly Step[],
  aside: readonly string[],
  known: Known = {},
): Card | undefined => cardsFor(steps, known).find((card) => !aside.includes(card.id));

/**
 * A date or a month as a person reads it, in their browser's English: "1 December 2026",
 * "March 2027". Its words are held together by no-break spaces, so a line never ends inside a date.
 */
function inWords(written: string, kind: 'date' | 'month', locale = writtenIn()): string {
  const at = new Date(`${kind === 'month' ? `${written}-01` : written}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return written;
  return new Intl.DateTimeFormat(locale, {
    ...(kind === 'date' ? { day: 'numeric' as const } : {}),
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(at)
    .replace(/\s/g, '\u00a0');
}

/** Words written as a date is: a year, with its month and its day where they're given. */
const WRITTEN_AS_DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/**
 * Why a date or month field can't take what was given. Words that aren't written as a date at
 * all are told how one is, whatever the form's limits: a browser can show a plain box for one
 * (Firefox does for a month), and "March 2027" isn't early or late, only unreadable. A date
 * written as one that the form still can't take is outside its limits, said in words.
 */
function outOfRange(
  kind: 'date' | 'month',
  given: string,
  min?: string,
  max?: string,
  locale = writtenIn(),
): string {
  const written = `This field takes ${kind === 'date' ? 'a date' : 'a month'}, written as ${kind === 'date' ? '2027-03-01' : '2027-03'}.`;
  if (!WRITTEN_AS_DATE.test(given)) return written;
  const [least, most] = [min, max].map((each) =>
    each === undefined || each === '' ? undefined : inWords(each, kind, locale),
  );
  const what = kind === 'date' ? 'a date' : 'a month';
  if (least !== undefined && most !== undefined) {
    return `This field takes ${what} from ${least} to ${most}.`;
  }
  if (least !== undefined) return `This field takes ${what} no earlier than ${least}.`;
  if (most !== undefined) return `This field takes ${what} no later than ${most}.`;
  return written;
}

/**
 * Why a form can't take these words for a step, said beside the box they were typed in, or
 * nothing when it can (`fitOf` is the judge). Never a reason to cut them short. Nothing is said
 * of a box with no words in it: there's nothing wrong with them yet.
 */
export function problemWith(step: Step, words: string, locale = writtenIn()): string | undefined {
  if (words.trim() === '' || fitOf(step, words) !== undefined) return undefined;
  const { kind, limits } = step.field;
  const typed = words.trim().length;
  if (limits.maxLength !== undefined && typed > limits.maxLength) {
    return `This field takes ${String(limits.maxLength)} characters at most. Yours is ${String(typed)}.`;
  }
  if (kind === 'date' || kind === 'month') {
    return outOfRange(kind, words.trim(), limits.min, limits.max, locale);
  }
  if (kind === 'number') {
    const [least, most] = [limits.min, limits.max].map((each) => (each === '' ? undefined : each));
    if (least !== undefined && most !== undefined) {
      return `This field takes a number from ${least} to ${most}.`;
    }
    if (least !== undefined) return `This field takes a number, ${least} or more.`;
    if (most !== undefined) return `This field takes a number, ${most} or less.`;
    return 'This field takes a number.';
  }
  const code = codeAlone(step.field);
  if (code !== undefined) {
    return `This field takes a number with its country code, such as ${code}.`;
  }
  return 'The form doesn’t take that answer here. Change it, or skip and answer on the page.';
}

/**
 * Why these words can't go in for a step, said beside the box they were typed in: the form can't
 * take them (`problemWith`), or they name another company they're applying to (SPEC 4.14's
 * company names), where that's checked. Nothing when they can.
 */
export const cardProblem = (
  step: Step,
  words: string,
  leftover: Leftover | null,
): string | undefined =>
  problemWith(step, words) ??
  (leftover === null ? undefined : leftoverSaid(leftoverOf(words, leftover)));
