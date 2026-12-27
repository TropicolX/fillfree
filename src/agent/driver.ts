import { leftoverFor, leftoverTyped } from '../companies/leftover';
import { isNeverGuessed, isPrivate, type Topic } from '../engine/classify';
import { fit, fitWords, holdsValue, isPlaceholder, plain, type Fit } from '../engine/fit';
import { wholeFill, withEntry, type AddedEntry } from '../engine/in-turn';
import { plan, type Answers, type Step } from '../engine/plan';
import { runOn, type CodeFill, type CodeStep, type FormPage } from '../engine/run';
import { monthsWith, yearsAsked, yearsWords } from '../engine/years';
import { createClient, MessageError, type Transport } from '../messaging/protocol';
import { PageContract } from '../page/contract';
import type { FillResult } from '../page/fill/basics';
import type { Field } from '../page/snapshot/fields';
import { withEveryJob } from '../profiles/every-job';
import { assessmentIn, assessmentStartedBy } from '../questions/assessment';
import { agrees, isAgreement } from '../questions/agreement';
import { noAiAsked } from '../research/no-ai';
import type { ClosedAsked, Picked } from '../writing/picks';
import type { AgentElement, Came } from './action';
import type { AgentPage, AskedField, NewAnswer, Outcome } from './loop';
import type { Found } from './policy';
import { elementOf, oneLine } from './view';

/*
 * The auto-apply agent's page: the loop's `AgentPage`, driven through fillfree's
 * script in the form's frame by messages, as the panel's own runs are. Code goes first with the
 * engine's run; the model's actions reach the page by element ID; what the page puts in the way
 * and whether a submit went are read there.
 */

/** Where the form is in the tab now. */
export interface Where {
  /** The name its frame's script answers under. */
  frame: string;
  /** The line to that frame's script, for the agent's own messages. */
  transport: Transport;
  /** The form as the panel's runs fill it (`formIn`): what code goes first with. */
  form: FormPage;
}

/** How a run drives a page. */
export interface Driving {
  /**
   * Finds the form in the tab now, in whichever frame holds it; nothing where no script of
   * fillfree's answers. Asked again whenever the frame it gave stops answering, as it does once
   * the page moves on.
   */
  locate: () => Promise<Where | undefined>;
  /** What the person has told fillfree: the profile and the saved answers. */
  answers: Answers;
  /**
   * Where the job at an address is posted, as country and region codes, from its employer's
   * board, as the panel asks it (`whereIs`): so a saved answer about the right to work answers a
   * question that names no country, as the panel's fill does. Left out, it's never known.
   */
  whereIs?: (address: string) => Promise<readonly string[] | undefined>;
  /**
   * The company the application at an address is for, and whose names count but its own (SPEC
   * 4.14's company names), where the answers don't say: so words the model types are checked for
   * other companies the person is applying to. Left out, it's what the answers say.
   */
  namesAt?: (address: string) => Promise<Names>;
  /** Takes the tab to an address and waits for it to load: the panel's to do. */
  navigate?: (url: string) => Promise<Outcome>;
  /**
   * The answers the form at an address held when its record was last kept, each with where it
   * came from, as the tracker keeps them: so a choice code made in a list that shows its choices
   * only once opened is still told as code's in a run carried on later. Left out, only this
   * run's own choices are known.
   */
  answeredAt?: (address: string) => Promise<readonly Answered[] | undefined>;
  /**
   * Writes the open questions on the page at an address that the person's stories and notes
   * cover, each as the side panel's draft is, for code to fill before the model's turn: the words
   * for each, by its field (`runDrafts`), what's being written let go at the run's stop. Left
   * out, the model answers them.
   */
  drafts?: (
    open: readonly OpenAsked[],
    address: string,
    signal?: AbortSignal,
  ) => Promise<readonly Drafted[]>;
  /**
   * Notes the bank entry a draft or a kept answer code put on the page came from, by the question
   * it answers: so the entry can name the application once its record is kept (SPEC 4.14). One
   * that didn't go in notes nothing.
   */
  filledFrom?: (filled: { question: string; entryId: string }) => Promise<unknown>;
  /**
   * Picks the closed questions on the page at an address that the person's resume answers, on
   * their AI, for code to fill before the model's turn: the choices for each, by its field. A
   * question it leaves is the person's, never the model's. Nothing where their AI couldn't be
   * asked, and the model has them, as without it. Left out, the model answers them.
   */
  picks?: (
    closed: readonly ClosedAsked[],
    address: string,
    signal?: AbortSignal,
  ) => Promise<readonly Picked[] | undefined>;
  /**
   * The ids of the resume's jobs that were the kind of work applied for, named by their AI, for
   * years in the kind of role on the page at an address: code adds up their dates. Asked once a
   * run, and only of a page that asks such a question. Nothing where their AI couldn't be asked:
   * the question is then the person's, as it is where none is named. Left out, it's always the
   * person's.
   */
  jobsLike?: (address: string, signal?: AbortSignal) => Promise<readonly string[] | undefined>;
  /**
   * The questions on the page at an address, by its plan, that only the person can answer and
   * nothing asked them before the start, for the run to stop for (`runAsks`). Left out, it stops
   * for none.
   */
  asks?: (steps: readonly Step[], address: string) => Promise<readonly AskedField[]>;
  /**
   * What the runs in this tab have put into its page, kept by the side panel from run to run
   * (`Puts`): each fill and file this run puts in is added. Left out, none is kept.
   */
  puts?: Puts;
  /**
   * How far apart what code fills goes in, in milliseconds, for a run the person watches
   * (`fillPace`); left out, as fast as the page answers.
   */
  pace?: number;
  /** How the driver waits between looks; a test's own, to run without a clock. */
  wait?: (ms: number) => Promise<void>;
}

/**
 * What the side panel's runs have put into the page in one tab, for "Undo the fill" once one is
 * over: each field's ID and what the page said it held after, in order, on the page at `address`.
 * A run carried on there adds to it. It starts afresh at another address, and where the page moved
 * on, as each page's IDs are its own.
 */
export interface Puts {
  address: string;
  put: [id: string, was: string][];
  /** The jobs and schools put in whole, on a form that takes them one at a time. */
  added: AddedEntry[];
  /** Told each time that changes, so the panel can show a field filled as it is. */
  changed?: () => void;
}

/** Nothing in the page is the runs' to take out any more: it moved on. */
const startAfresh = (puts: Puts) => {
  puts.put = [];
  puts.added = [];
  puts.changed?.();
};

/** An open question on the page, by its field, with what the form says of it. */
export interface OpenAsked {
  id: string;
  /** The question as the form asks it: page text, never instructions. */
  question: string;
  maxLength?: number;
  hint?: string;
}

/** The words written for an open question, by its field, and the bank entry they told. */
export interface Drafted {
  id: string;
  words: string;
  from?: string;
}

/** A question the form asked, the answer it held, and where that came from, where it's known. */
export interface Answered {
  question: string;
  answer: string;
  came?: Came;
}

/** What code chose for each question, by its words: the value it left, and where that came from. */
type Chosen = Map<string, { value: string; came: Came }>;

/** A question's words, as the tracker's record keeps them. */
const questionOf = (field: Field) => oneLine(elementOf(field).label).slice(0, 1000);

/** A list that shows its choices only once opened, read closed: none of its choices are known. */
const closed = ({ kind, options }: Field) => kind === 'combobox' && options.length === 0;

/** Where a code step's words came from: for one kept from a form, the company it was for. */
const cameFrom = ({ from, kept }: CodeStep): Came =>
  kept === undefined
    ? { from }
    : { from: 'kept', ...(kept.company === undefined ? {} : { company: kept.company }) };

/** The company an application is for, and whose names count but its own, where they're known. */
export type Names = Pick<Answers, 'company' | 'theirs'>;

/** Why an action's outcome isn't known: the page moved on while it was done. */
const MOVED_ON: Outcome = {
  done: false,
  why: 'the page moved on as it was done, so whether it took is not known',
  movedOn: true,
};

/** What a page with no script of fillfree's answering says, as a frame gone does. */
const noForm = () => new MessageError('NoReceiver', 'No form of fillfree’s here.');
const nobodyAnswered = (error: unknown) =>
  error instanceof MessageError && error.remoteName === 'NoReceiver';

/** Between two looks at a page that's still drawing its form, or still saying how a submit went. */
const LOOK_STEP = 500;
/** How long a page may take to draw its form: an Ashby posting can take 16 to 30 seconds. */
const FORM_WAIT = 30_000;
/** How long a page is watched for whether a submit went, before it's the person's to tell. */
const SENT_WAIT = 10_000;

/**
 * Questions code answers from what fillfree knows, and the person where it can't, never the
 * model: how they heard of the job, from where fillfree found it, their years with a skill, from
 * the resume's dates, and whether they've worked at the company, from the resume's jobs.
 */
const CODE_OR_THEIRS: readonly Topic[] = ['how-heard', 'years', 'worked-here'];

/** Kinds of field a model's words are typed into. */
const TYPED = new Set(['text', 'email', 'tel', 'url', 'number', 'date', 'month', 'longText']);
/** Kinds of field a model's words choose one of the choices of. */
const CHOSEN = new Set(['select', 'choice', 'listbox', 'combobox']);
/** Kinds of field holding a choice: one of a list's, a yes or no, boxes ticked. */
const CHOICES = new Set([...CHOSEN, 'checkbox', 'checkboxes', 'switch']);
/**
 * Whether a question is never the model's, whoever the plan gives it to: one fillfree never
 * guesses, one code answers or the person does (`CODE_OR_THEIRS`), or an assessment's.
 */
const keptFromModel = ({ topic, field }: Step) =>
  isNeverGuessed(topic) || CODE_OR_THEIRS.includes(topic) || assessmentIn(field) !== undefined;
/** The choices a lone box is asked with: ticked, or left as it is. */
const BOX_CHOICES = ['Yes', 'No'];
/** At most this many picks in a go, each of what the one before brought up on the page. */
const PICK_ROUNDS = 3;
/**
 * A field as a closed question their AI may pick from the resume: a list read with its choices, one
 * of a few, boxes to tick, or a lone box, asked as yes or no. Never one asking for an agreement
 * (`agrees`), which no resume answers, nor one with no words to ask by or no choices read.
 */
function closedAsked(field: Field): ClosedAsked | undefined {
  const question = oneLine(field.label || field.group);
  if (question === '' || agrees(field)) return undefined;
  if (field.kind === 'checkbox' || field.kind === 'switch') {
    return { id: field.id, question, choices: BOX_CHOICES, many: false };
  }
  const many = field.kind === 'checkboxes';
  if (!many && (!CHOSEN.has(field.kind) || field.limits.multiple === true)) return undefined;
  const choices = field.options
    .filter((option) => !isPlaceholder(option))
    .map(({ label }) => oneLine(label))
    .filter((label) => label !== '');
  return choices.length === 0 ? undefined : { id: field.id, question, choices, many };
}
/**
 * What their AI's choices put into a field: one of its choices, its boxes ticked, or a lone box
 * ticked for "Yes", none of it sure, so each stays marked for the person to check; a lone box's
 * "No" leaves it as it is. Nothing where the field no longer has a choice it was asked with.
 */
function pickFit(field: Field, choices: readonly string[]): Fit | 'as-is' | undefined {
  if (field.kind === 'checkbox' || field.kind === 'switch') {
    return choices[0] === 'Yes' ? { kind: 'tick', sure: false } : 'as-is';
  }
  const options = choices.flatMap((choice) => {
    const option = field.options.find(
      (each) => !isPlaceholder(each) && oneLine(each.label) === choice,
    );
    return option === undefined ? [] : [option];
  });
  if (options.length !== choices.length) return undefined;
  if (field.kind === 'checkboxes') return { kind: 'ticks', options, sure: false };
  const [option] = options;
  return option === undefined ? undefined : { kind: 'option', option, sure: false };
}
/** A field as it is before anything's in it: no words, no tick, nothing chosen. */
const emptied = (field: Field): Field => ({
  ...field,
  value: Array.isArray(field.value) ? [] : typeof field.value === 'boolean' ? false : '',
  options: field.options.map((option) => ({ ...option, chosen: false })),
});
/**
 * Whether a field holds what a fit puts in: the very words typed, the choice by its words, or the
 * box ticked. Words typed are compared as they are, so one changed is the person's or a model's.
 */
function holdsFit({ kind, value }: Field, fitted: Fit): boolean {
  if (fitted.kind === 'tick') return value === true;
  if (fitted.kind === 'ticks') {
    const labels = fitted.options.map(({ label }) => plain(label));
    return (
      Array.isArray(value) &&
      value.length === labels.length &&
      value.every((each) => labels.includes(plain(each)))
    );
  }
  const words = fitWords(fitted);
  if (Array.isArray(value)) return value.some((each) => plain(each) === plain(words));
  if (typeof value !== 'string') return false;
  return TYPED.has(kind) ? value.trim() === words.trim() : plain(value) === plain(words);
}
/**
 * Where each answer on a page came from, and the fields whose new answers hold "Submit for me". An
 * answer is the person's where it's what code would put there from what they told fillfree, as it
 * would fill the form were it empty; anything else is new. A list that shows its choices only once
 * opened is read closed, so which of them code would choose can't be told from the page: it's the
 * person's only where code chose what it holds, in this run or one before (`chosen`), and else
 * new. New words typed hold the submit: a draft of the model's, or anything else typed. So does a
 * new choice a model could have made: never the page's own, as its markup sets it (`byDefault`),
 * unless the run chose it (`modelChose`); never one on a field only the person answers
 * (`theirsOnly`, which code keeps a model from filling), unless the run chose it from their AI's
 * word, as it does years in the kind of role; and never a box agreeing to the employer's terms,
 * which no profile or saved answer ticks, so it would hold every form that asks one.
 * An unknown always waits for the person (SPEC 2.4).
 */
function answersIn(
  fields: readonly Field[],
  known: Answers,
  chosen: Chosen,
  theirsOnly: ReadonlySet<string>,
  modelChose: ReadonlySet<string>,
) {
  const coded = new Map(
    plan(fields.map(emptied), known, fields).flatMap((step) =>
      step.by === 'code' ? [[step.field.id, step] as const] : [],
    ),
  );
  const cameTo = (field: Field): Came => {
    if (closed(field)) {
      const was = chosen.get(questionOf(field));
      return was?.value === field.value ? was.came : { from: 'new' };
    }
    const step = coded.get(field.id);
    return step !== undefined && holdsFit(field, step.fit) ? cameFrom(step) : { from: 'new' };
  };
  const came = new Map<string, Came>();
  const held = new Set<string>();
  for (const field of fields) {
    if (field.locked || !holdsValue(field)) continue;
    const from = cameTo(field);
    came.set(field.id, from);
    if (from.from !== 'new') continue;
    const runChose = modelChose.has(questionOf(field));
    if (
      TYPED.has(field.kind) ||
      (CHOICES.has(field.kind) &&
        (field.byDefault !== true || runChose) &&
        (!theirsOnly.has(field.id) || runChose) &&
        !isAgreement(field))
    ) {
      held.add(field.id);
    }
  }
  return { came, held };
}
/** What the model says to tick a box with. */
const TICK = /^(ticked|tick|yes|true|checked)$/i;

/** Why a fill or a press didn't take, in words for the model. */
const WHY: Record<Extract<FillResult, { done: false }>['why'] | 'theirs', string> = {
  gone: 'it is no longer on the page',
  locked: 'it cannot be changed',
  filled: 'it holds an answer already, and nothing there is replaced',
  refused: 'the page did not take it',
  'not-yet': 'fillfree cannot fill this kind of field yet',
  theirs: "it is the person's to answer: fillfree never answers it",
};

/** Why words that name other companies the person is applying to aren't put in, for the model. */
const leftoverWhy = (named: readonly string[]) =>
  `it names ${named.join(' and ')}, which the person is also applying to: write it without ${
    named.length === 1 ? 'that name' : 'those names'
  }`;

/** What's asked of an address once a run, kept: one that failed says nothing this run. */
function once<T>(
  asked: Map<string, Promise<T | undefined>>,
  address: string,
  ask: (address: string) => Promise<T | undefined>,
): Promise<T | undefined> {
  let known = asked.get(address);
  if (known === undefined) {
    known = ask(address).catch(() => undefined);
    asked.set(address, known);
  }
  return known;
}

const outcomeOf = (result: FillResult): Outcome =>
  result.done
    ? { done: true }
    : {
        done: false,
        why: WHY[result.why],
        ...(result.why === 'refused' ? { refused: true } : {}),
      };

/** What came of a fill, with what the page says the field holds now. */
const filledAs = (result: FillResult): Outcome =>
  result.done ? { done: true, value: result.value } : outcomeOf(result);

/** Puts in an answer the person hasn't approved, told as it goes in and once it has, or hasn't. */
async function putNew(form: Pick<Where['form'], 'fill'>, field: Field, fit: Fit, told?: NewAnswer) {
  const element = elementOf(field);
  told?.(element);
  const outcome = filledAs(await form.fill(field.id, fit));
  told?.(element, outcome);
  return outcome.done;
}

/**
 * What a model's words put into a field: typed, one of its choices, or a box ticked. The model's
 * answers are never sure, so each stays marked for the person to check. A field it can't put
 * words into is said with why.
 */
function fitFor(field: Field, value: string): { fit: Fit } | { why: string } {
  if (TYPED.has(field.kind)) return { fit: { kind: 'text', text: value, sure: false } };
  if (CHOSEN.has(field.kind)) {
    // A list that shows its choices only once opened is typed into, as the panel's runs do.
    if (field.options.length === 0) return { fit: { kind: 'text', text: value, sure: false } };
    const option = field.options.find(({ label }) => label === value);
    return option === undefined
      ? { why: `"${value}" is not one of its choices` }
      : { fit: { kind: 'option', option, sure: false } };
  }
  if (field.kind === 'checkbox' || field.kind === 'switch') {
    return TICK.test(value.trim())
      ? { fit: { kind: 'tick', sure: false } }
      : { why: 'a box is only ever ticked, never unticked' };
  }
  return { why: `a ${field.kind} is the person's to fill` };
}

/** A set of words for each address, made the first time it's asked for. */
function perAddress() {
  const sets = new Map<string, Set<string>>();
  return (address: string) => {
    const set = sets.get(address) ?? new Set<string>();
    sets.set(address, set);
    return set;
  };
}

/** The loop's page, driven through fillfree's script in the form's frame. */
export function drivenPage({
  locate,
  answers,
  whereIs,
  namesAt,
  navigate,
  answeredAt,
  drafts,
  filledFrom,
  picks,
  jobsLike,
  asks,
  puts,
  pace = 0,
  wait = (ms) =>
    new Promise((done) => {
      setTimeout(done, ms);
    }),
}: Driving): AgentPage {
  let where: Where | undefined;
  // Whether the form was found once already: found again, the page has moved on.
  let found = false;
  // The address of the page as last read, which code fills as it was read.
  let readAt = '';
  // Where each address's job is, asked once a run: a board that failed says nothing this run.
  const places = new Map<string, Promise<readonly string[] | undefined>>();
  // The company each address's application is for, and whose names count, asked once a run.
  const names = new Map<string, Promise<Names | undefined>>();
  // What code chose at each address, by each question's words: from the record of a run before,
  // asked once a run, then from each of this run's fills.
  const choices = new Map<string, Promise<Chosen | undefined>>();
  // The questions the run chose an answer to at each address, the model or code from their AI's
  // word, by their words: new whatever the page says its markup set later, as a form drawn again
  // writes its choices in.
  const modelChoseAt = perAddress();
  // The closed questions at each address asked of their AI this run, by their words, whatever
  // came of it, and of those the ones it left, the person's; and the lists that showed nothing
  // when opened, a typeahead's or one waiting on another answer, with the page's answers then:
  // they're opened again once those change.
  const pickAskedAt = perAddress();
  const pickLeftAt = perAddress();
  const pickEmptyAt = perAddress();
  const pickEmptyWhen = new Map<string, string>();
  // The resume's jobs their AI named as the kind of work applied for, asked once a run.
  let likeTheRole: Promise<readonly string[] | undefined> | undefined;
  const chosenAt = async (address: string): Promise<Chosen> =>
    (await once(choices, address, async () => {
      // A record that can't be read is none: the run's own choices are still known.
      const answered = (await answeredAt?.(address).catch(() => undefined)) ?? [];
      return new Map(
        answered.flatMap(({ question, answer, came }) =>
          came === undefined ? [] : [[question, { value: answer, came }] as const],
        ),
      );
    })) ?? new Map();
  /**
   * The person's answers, with where the job at an address is, where its board says, and the
   * company it's for and whose names count, where the answers don't say.
   */
  const answersAt = async (address: string): Promise<Answers> => {
    if (address === '') return answers;
    const [jobIn, named] = await Promise.all([
      whereIs === undefined ? undefined : once(places, address, whereIs),
      namesAt === undefined || answers.theirs !== undefined
        ? undefined
        : once(names, address, namesAt),
    ]);
    return {
      ...answers,
      ...(jobIn === undefined ? {} : { jobIn }),
      ...(named?.company === undefined ? {} : { company: named.company }),
      ...(named?.theirs === undefined ? {} : { theirs: named.theirs }),
    };
  };
  /**
   * The form as found, each fill and file that goes in added to `puts`. Found again, the page has
   * moved on, and what went into the one before is no longer there to take out.
   */
  const keeping = (at: Where | undefined): Where | undefined => {
    if (at === undefined || puts === undefined) return at;
    if (found) startAfresh(puts);
    found = true;
    const { form } = at;
    const kept = (id: string, result: FillResult) => {
      if (result.done) {
        puts.put.push([id, result.value]);
        puts.changed?.();
      }
      return result;
    };
    const { attach, ...page } = form;
    return {
      ...at,
      form: {
        ...page,
        fill: async (id, fit, over) => kept(id, await form.fill(id, fit, over)),
        ...(attach === undefined
          ? {}
          : { attach: async (id, file) => kept(id, await attach(id, file)) }),
      },
    };
  };
  type Send = ReturnType<typeof createClient<typeof PageContract>>;
  /**
   * Reads the form where it is. A frame that no longer answers, as a page that has moved on
   * leaves it, is looked for again once, and the read is asked of the new one.
   */
  const withForm = async <T>(read: (send: Send, at: Where) => Promise<T>): Promise<T> => {
    const once = async () => {
      where ??= keeping(await locate());
      if (where === undefined) throw noForm();
      return read(createClient(PageContract, where.transport, { to: where.frame }), where);
    };
    try {
      return await once();
    } catch (error) {
      if (!nobodyAnswered(error)) throw error;
      where = undefined;
      return once();
    }
  };
  /**
   * Does something to the page as it was last read, once, and only to that page. A frame that
   * stops answering while it's done, as a press that takes the page on leaves it, is never asked
   * again, and nothing more is done anywhere until the page is read again: element IDs start
   * again on every page, so the same ID there is another element, one the model hasn't seen.
   * So a page's next fills in the same call don't go to the new page either.
   * The run is told the page moved on, and reads the new one next.
   */
  const acting = async (act: (send: Send, at: Where) => Promise<Outcome>): Promise<Outcome> => {
    if (where === undefined) return MOVED_ON;
    try {
      return await act(createClient(PageContract, where.transport, { to: where.frame }), where);
    } catch (error) {
      if (!nobodyAnswered(error)) throw error;
      where = undefined;
      return MOVED_ON;
    }
  };
  /**
   * The page now, all from one frame: its fields, what may be pressed and what's in the way, or
   * nothing where there's no form. Read again whole from the new frame should the page move on
   * partway, so no read mixes one page's IDs with another's frame.
   */
  const look = () =>
    withForm(async (send) => ({
      page: await send('readPage', {}),
      ...(await send('readActions', {})),
      ...(await send('readBlocker', {})),
    })).catch((error: unknown) => {
      if (nobodyAnswered(error)) return undefined;
      throw error;
    });
  return {
    read: async () => {
      let seen = await look();
      // A page still drawing its form shows nothing yet, and one whose script hasn't started
      // answers nothing: each waited for, as a person would.
      for (
        let waited = 0;
        (seen === undefined || seen.page.fields.length + seen.actions.length === 0) &&
        waited < FORM_WAIT;
      ) {
        await wait(LOOK_STEP);
        waited += LOOK_STEP;
        seen = await look();
      }
      if (seen === undefined) return { address: '', elements: [] };
      const { page, actions, blocker } = seen;
      readAt = page.address;
      // Another page's IDs are its own: what went into the one before stays out of an undo here.
      if (puts !== undefined && puts.address !== readAt) {
        puts.address = readAt;
        startAfresh(puts);
      }
      const known = await answersAt(page.address);
      // A question fillfree never guesses is the person's, or a saved answer's: never the
      // model's, whoever the plan gives it to. A saved answer code couldn't put in stays where
      // it is, for the person (SPEC 2.4). So is how they heard of the job: code
      // says where fillfree found it, and where it didn't, only they know (SPEC 4.14). And so
      // are their years with a skill: code answers from the resume's dates, never more than they
      // show, and where it can't, only they know (SPEC 4.14's "never overstate"). And an
      // assessment is theirs to do, answered or not (SPEC 2.4). And a closed question their AI
      // left, as their resume doesn't say: a guess is no answer.
      const steps = plan(page.fields, known);
      const assessed = new Set(
        page.fields.filter((field) => assessmentIn(field) !== undefined).map(({ id }) => id),
      );
      const left = pickLeftAt(page.address);
      const leftHere = (step: Step) => left.has(questionOf(step.field));
      const guarded = new Set(
        steps.filter((step) => keptFromModel(step) || leftHere(step)).map(({ field }) => field.id),
      );
      // Of those, the ones whose answers the model is never shown (`PRIVATE_TOPICS`).
      const withheld = new Set(
        steps.filter((step) => isPrivate(step.topic)).map(({ field }) => field.id),
      );
      // Of those, the ones still the person's to answer, as the plan says from the field itself:
      // a box unticked counts, one locked doesn't. How they heard, their years, or a question
      // their AI left, only where the form needs it: one it doesn't is left empty, as they may
      // leave it.
      const theirs = new Set(
        steps
          .filter(
            (step) =>
              (step.by === 'person' &&
                (step.why === 'never-guessed' ||
                  step.why === 'assessment' ||
                  (CODE_OR_THEIRS.includes(step.topic) && step.field.required))) ||
              (step.by === 'model' && step.field.required && leftHere(step)),
          )
          .map(({ field }) => field.id),
      );
      // Those whose answer is that they hold nothing, as the plan has it.
      const answered = new Set(
        steps
          .filter((step) => step.by === 'nobody' && step.why === 'answered')
          .map(({ field }) => field.id),
      );
      const { came, held } = answersIn(
        page.fields,
        known,
        await chosenAt(page.address),
        guarded,
        modelChoseAt(page.address),
      );
      // An assessment's field, and a button that starts one, show the model none of their words
      // (SPEC 2.4: "no request is made about it"); one still to do, field or button, is the
      // run's to stop for, in the page's order (DESIGN 6, "An assessment").
      const assessments: Found[] = [];
      for (const step of steps) {
        if (step.by === 'person' && step.why === 'assessment') {
          assessments.push({ assessment: step.assessment, label: step.field.label });
        }
      }
      const elements: AgentElement[] = [
        ...page.fields.map((field) => ({
          ...elementOf(field),
          ...(guarded.has(field.id) ? { guarded: true } : {}),
          ...(withheld.has(field.id) ? { withheld: true } : {}),
          ...(theirs.has(field.id) ? { theirs: true } : {}),
          ...(held.has(field.id) ? { newWords: true } : {}),
          ...(assessed.has(field.id) ? { assessment: true } : {}),
          ...(answered.has(field.id) ? { answered: true } : {}),
          ...(came.has(field.id) ? { came: came.get(field.id) } : {}),
        })),
        ...actions.map(({ id, role, label, locked, submits, apart }) => {
          const started = assessmentStartedBy(label);
          if (started !== undefined) assessments.push({ assessment: started, label });
          return {
            id,
            role,
            label,
            ...(locked ? { locked } : {}),
            ...(submits ? { submits } : {}),
            ...(apart === true ? { apart } : {}),
            // One that starts an assessment is the person's to press (SPEC 2.4).
            ...(started === undefined ? {} : { guarded: true, assessment: true }),
          };
        }),
      ];
      // The form's own sentence asking applicants not to use AI, as the panel reads it (SPEC 2.4).
      const asksNoAi = noAiAsked(
        page.fields.flatMap(({ group, label, hint }) => [group, label, hint]),
      );
      return {
        address: page.address,
        elements,
        ...(blocker === undefined ? {} : { blocker }),
        ...(asksNoAi === undefined ? {} : { asksNoAi }),
        ...(assessments.length === 0 ? {} : { assessments }),
      };
    },
    codeFirst: async (signal?: AbortSignal, told?: (fill: CodeFill) => void) => {
      // Once, as every change to the page is: a page with no form, or one that moves on while
      // code fills it, is filled next turn, if anything, from a fresh read.
      let filled = 0;
      const known = await answersAt(readAt);
      // Each answer kept from a form that went in, by its question: its entry names the
      // application, once the page is done with.
      const keptIn: { question: string; entryId: string }[] = [];
      try {
        await acting(async (_, { form }) => {
          const run = await runOn(form, known, {
            pace,
            stopped: () => signal?.aborted === true,
            wait,
            onAttached: ({ topic }) => told?.({ topic, from: 'file' }),
            onFilled: ({ topic, from }, _, other) => told?.({ topic, from, ...other }),
            onAdded: (added) => {
              if (puts !== undefined) {
                puts.added = withEntry(puts.added, added, puts.put);
                // Taken out as a whole, not by the fields it went in through.
                puts.put = puts.put.filter(([id]) => !added.fields.includes(id));
                puts.changed?.();
              }
              told?.(wholeFill(added));
            },
          });
          const files = [run.attached, run.letter].filter(
            (each) => each !== undefined && 'name' in each,
          );
          filled = run.filled.length + files.length + (run.added?.length ?? 0);
          const chosen = await chosenAt(readAt);
          for (const { step, value } of run.filled) {
            chosen.set(questionOf(step.field), { value, came: cameFrom(step) });
            const entryId = step.kept?.entryId;
            if (entryId !== undefined) keptIn.push({ question: questionOf(step.field), entryId });
          }
          return { done: true };
        });
      } finally {
        // As well where the page moved on after they went in.
        for (const one of keptIn) await filledFrom?.(one).catch(() => undefined);
      }
      return filled;
    },
    ...(picks === undefined && jobsLike === undefined
      ? {}
      : {
          pickFirst: async (signal?: AbortSignal, told?: NewAnswer) => {
            // Years in the kind of role, then the page's closed questions as it is now, the
            // model's in the plan, each asked of their AI once a run however often it's read: a
            // list that shows its choices only once opened is opened to read them, as this is a
            // run the person started, and one that showed nothing is opened again only once the
            // page's answers change. A question a pick brings up is asked next, in the same go; a
            // pick code can't put in stays the model's.
            let filled = 0;
            let leftNow = 0;
            const stopped = () => signal?.aborted === true;
            const known = await answersAt(readAt);
            const asked = pickAskedAt(readAt);
            const left = pickLeftAt(readAt);
            const empty = pickEmptyAt(readAt);
            await acting(async (send, { form }) => {
              // Years in the kind of role, each tried once a run: their AI names the resume's jobs
              // that were that kind of work, and code adds up their dates, as for any years, and
              // puts the total in as a pick goes in. Where it names none or couldn't be asked, or
              // the total doesn't fit, the question stays the person's.
              if (jobsLike !== undefined) {
                // The jobs on all their resumes, as their AI is given them (`withEveryJob`).
                const every = withEveryJob(known.profile, known.profiles);
                const { fields } = await send('readPage', {});
                for (const { field, topic, by } of plan(fields, known)) {
                  if (stopped()) break;
                  const words = questionOf(field);
                  const role = yearsAsked(field.label);
                  if (topic !== 'years' || by !== 'person' || role?.of !== 'role') continue;
                  if (asked.has(words)) continue;
                  likeTheRole ??= jobsLike(readAt, signal);
                  const like = await likeTheRole;
                  if (stopped() || like === undefined || like.length === 0) break;
                  asked.add(words);
                  const months = monthsWith(every, role, known.today ?? new Date(), like);
                  if (months === undefined) continue;
                  const read = closed(field)
                    ? { ...field, options: (await send('readChoices', { id: field.id })).options }
                    : field;
                  const said = yearsWords(read, months);
                  const fitted = said === undefined ? undefined : fit(read, said);
                  if (fitted === undefined) continue;
                  if (!(await putNew(form, field, { ...fitted, sure: false }, told))) continue;
                  modelChoseAt(readAt).add(words);
                  filled += 1;
                }
              }
              for (let round = 0; picks !== undefined && round < PICK_ROUNDS; round += 1) {
                const { fields } = await send('readPage', {});
                const answers = JSON.stringify(fields.map(({ id, value }) => [id, value]));
                if (pickEmptyWhen.get(readAt) !== answers) empty.clear();
                pickEmptyWhen.set(readAt, answers);
                const asking: { one: ClosedAsked; words: string; field: Field }[] = [];
                for (const step of plan(fields, known)) {
                  if (stopped()) break;
                  const words = questionOf(step.field);
                  const done = asked.has(words) || empty.has(words);
                  if (step.by !== 'model' || keptFromModel(step) || done) continue;
                  let { field } = step;
                  if (closed(field)) {
                    const { options } = await send('readChoices', { id: field.id });
                    if (options.length === 0) {
                      empty.add(words);
                      continue;
                    }
                    field = { ...field, options };
                  }
                  const one = closedAsked(field);
                  if (one !== undefined) asking.push({ one, words, field });
                }
                if (stopped() || asking.length === 0) break;
                for (const { words } of asking) asked.add(words);
                const picked = await picks(
                  asking.map(({ one }) => one),
                  readAt,
                  signal,
                );
                if (picked === undefined) break;
                let went = 0;
                // A lone box their AI says "No" to is left as it is, and is the person's as a
                // question it left is: the model never ticks it.
                const answered = new Set<string>();
                for (const { id, choices } of picked) {
                  if (stopped()) break;
                  const field = asking.find(({ one }) => one.id === id)?.field;
                  const fit = field === undefined ? undefined : pickFit(field, choices);
                  if (fit === 'as-is') continue;
                  answered.add(id);
                  if (field === undefined || fit === undefined) continue;
                  if (!(await putNew(form, field, fit, told))) continue;
                  modelChoseAt(readAt).add(questionOf(field));
                  went += 1;
                  filled += 1;
                }
                if (stopped()) break;
                for (const { one, words } of asking) {
                  if (answered.has(one.id) || left.has(words)) continue;
                  left.add(words);
                  leftNow += 1;
                }
                if (went === 0) break;
              }
              return { done: true };
            });
            return { filled, left: leftNow };
          },
        }),
    ...(drafts === undefined
      ? {}
      : {
          draftFirst: async (signal?: AbortSignal, told?: NewAnswer) => {
            // The page's open questions as it is now, the model's in the plan, each written once
            // a run however often it's read (`runDrafts`); a draft code can't put in stays the
            // model's.
            let filled = 0;
            const known = await answersAt(readAt);
            await acting(async (send, { form }) => {
              const { fields } = await send('readPage', {});
              const open = plan(fields, known).flatMap(({ field, by }): OpenAsked[] => {
                const question = oneLine(field.label || field.group);
                if (by !== 'model' || field.kind !== 'longText' || question === '') return [];
                const { maxLength } = field.limits;
                return [
                  {
                    id: field.id,
                    question,
                    ...(maxLength === undefined ? {} : { maxLength }),
                    ...(field.hint === '' ? {} : { hint: field.hint }),
                  },
                ];
              });
              if (open.length === 0) return { done: true };
              const leftover = leftoverFor(known);
              for (const { id, words, from } of await drafts(open, readAt, signal)) {
                if (signal?.aborted === true) break;
                const field = fields.find((each) => each.id === id);
                if (field === undefined) continue;
                const fit: Fit = { kind: 'text', text: words, sure: false };
                // Never another company they're applying to, in words typed as theirs (SPEC 4.14).
                if (leftoverTyped(field, fit, leftover).length > 0) continue;
                if (!(await putNew(form, field, fit, told))) continue;
                filled += 1;
                const question = open.find((each) => each.id === id)?.question;
                if (from !== undefined && question !== undefined) {
                  await filledFrom?.({ question, entryId: from }).catch(() => undefined);
                }
              }
              return { done: true };
            });
            return filled;
          },
        }),
    ...(asks === undefined && picks === undefined
      ? {}
      : {
          stopsFor: async () => {
            // The page as it is now, its plan made as code fills it; a page with no form asks none.
            const known = await answersAt(readAt);
            const fields = await withForm(
              async (send) => (await send('readPage', {})).fields,
            ).catch((error: unknown) => {
              if (nobodyAnswered(error)) return [];
              throw error;
            });
            if (fields.length === 0) return [];
            const steps = plan(fields, known);
            const asked = (await asks?.(steps, readAt)) ?? [];
            // With the questions their AI left that the form needs, in the form's words, as the
            // stop at a submit names them; all in the page's order.
            const left = pickLeftAt(readAt);
            const leftover = steps.flatMap(({ field, by }): AskedField[] =>
              by === 'model' &&
              field.required &&
              left.has(questionOf(field)) &&
              !asked.some(({ id }) => id === field.id)
                ? [{ id: field.id, words: elementOf(field).label }]
                : [],
            );
            const at = new Map(fields.map(({ id }, index) => [id, index] as const));
            return [...asked, ...leftover].sort(
              (one, other) => (at.get(one.id) ?? 0) - (at.get(other.id) ?? 0),
            );
          },
        }),
    click: (id) => acting(async (send) => outcomeOf(await send('pressAction', { id }))),
    fill: (id, value) =>
      acting(async (send, { form }) => {
        const field = (await send('readPage', {})).fields.find((each) => each.id === id);
        if (field === undefined) return { done: false, why: WHY.gone };
        // A question their AI left is the person's, whatever view of the page the model had.
        if (pickLeftAt(readAt).has(questionOf(field))) return { done: false, why: WHY.theirs };
        const fitted = fitFor(field, value);
        if ('why' in fitted) return { done: false, why: fitted.why };
        // Never another company they're applying to, in words typed as theirs (SPEC 4.14).
        const named = leftoverTyped(field, fitted.fit, leftoverFor(await answersAt(readAt)));
        if (named.length > 0) return { done: false, why: leftoverWhy(named) };
        const outcome = filledAs(await form.fill(id, fitted.fit));
        if (outcome.done && CHOICES.has(field.kind)) modelChoseAt(readAt).add(questionOf(field));
        return outcome;
      }),
    scroll: (direction) =>
      acting(async (send) =>
        (await send('scrollPage', { direction })).done
          ? { done: true }
          : { done: false, why: 'the page cannot be scrolled here' },
      ),
    goTo: async (url) => {
      if (navigate === undefined) return { done: false, why: 'this run cannot go to another page' };
      const went = await navigate(url);
      // The form is looked for again on the new page, in whichever frame holds it there.
      where = undefined;
      return went;
    },
    sent: async () => {
      // Watched a while: a page takes a moment to say how a submit went. A page that moves on
      // takes its frame with it, and the form is looked for again on the new one.
      for (let waited = 0; waited <= SENT_WAIT; waited += LOOK_STEP) {
        const now = await withForm((send) => send('readSent', {})).catch(() => undefined);
        if (now !== undefined && now.sent !== 'unknown') return now.sent;
        await wait(LOOK_STEP);
      }
      return 'unknown';
    },
  };
}
