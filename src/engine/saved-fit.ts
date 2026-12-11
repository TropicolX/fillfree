import { answerWords, type Standing } from '../bank/standing';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { askedInAnotherLanguage, type NeverGuessed } from './classify';
import { fit, fitYesNo, plain, type Fit } from './fit';
import { workRightsAnswer } from './work-rights';

/** Everything a field asks with: its label, its group's question and its hint. */
const askedIn = (field: Field) => [field.label, field.group, field.hint].filter(Boolean).join(' ');

/** Declining to answer, as forms word it, in compared text ("don't" is "don t"). */
const DECLINE =
  /\b(prefer not|decline|don t (wish|want)|do not (wish|want)|choose not|rather not|not to (say|answer|disclose|specify|self identify))\b/;

/**
 * How each self-ID answer reads among a form's options: exactly, as the whole label, or within a
 * longer one. "Prefer not to say" is any way of declining.
 */
const SELF_ID: Readonly<Record<string, { exact: RegExp; within: RegExp }>> = {
  woman: { exact: /^(woman|female|f)$/, within: /\b(woman|female)\b/ },
  man: { exact: /^(man|male|m)$/, within: /\b(man|male)\b/ },
  'non-binary': { exact: /^non binary$/, within: /\bnon binary\b/ },
  'not-say': { exact: DECLINE, within: DECLINE },
};

/** Disability and veteran status, when the options don't start with "yes" or "no". */
const STATUS: Readonly<Record<string, Readonly<Record<string, RegExp>>>> = {
  disability: {
    yes: /\bi (have|had) a disability\b/,
    no: /\bi (do not|don t) have a disability\b/,
  },
  // A veteran, as "answer once" asks it; never a protected veteran, which is narrower. Not a
  // veteran is not one of any kind, but "I am a veteran, but not a protected one"
  // is someone else's answer.
  veteran: {
    yes: /^(?!.*\bnot\b).*\bi am a veteran\b/,
    no: /^(?!.*\bi am a veteran\b).*\bnot a (protected )?veteran\b/,
  },
};

/**
 * The one option that says an answer: a label that is exactly it first, so "Man" wins over
 * "Transgender man"; else the one label that holds it. Nothing when none does, or several do
 * equally, which leaves it to the person.
 */
function optionSaying(field: Field, exact: RegExp, within: RegExp): FieldOption | undefined {
  const labelled = field.options.map((option) => ({ option, label: plain(option.label) }));
  for (const pattern of [exact, within]) {
    const [first, ...more] = labelled.filter(({ label }) => label !== '' && pattern.test(label));
    if (first !== undefined) return more.length === 0 ? first.option : undefined;
  }
  return undefined;
}

const LISTS = new Set(['select', 'combobox', 'listbox', 'choice']);

/**
 * Whether a field asks if a veteran is a protected one, in its question or its choices. Being a
 * veteran doesn't say: a form asking that asks them, in a list or a text field alike.
 */
const asksProtected = (field: Field) =>
  [askedIn(field), ...field.options.map((option) => option.label)].some((text) =>
    /\bprotected\b/.test(plain(text)),
  );

/**
 * A self-ID answer fitted: its words in a text field, or its option in a list. A disability or
 * veteran status of yes or no is an option starting with the word, or one saying it.
 */
function selfId(
  field: Field,
  answer: Standing,
  status?: 'disability' | 'veteran',
): Fit | undefined {
  if (field.locked) return undefined;
  const choice = answer.choice;
  if (status === 'veteran' && choice === 'yes' && asksProtected(field)) return undefined;
  if (!LISTS.has(field.kind)) return fit(field, answerWords(answer));
  if (status !== undefined && (choice === 'yes' || choice === 'no')) {
    const byWord = fitYesNo(field, choice === 'yes');
    if (byWord !== undefined) return byWord;
    const pattern = STATUS[status]?.[choice];
    const option = pattern === undefined ? undefined : optionSaying(field, pattern, pattern);
    return option === undefined ? undefined : { kind: 'option', option, sure: true };
  }
  const reads = SELF_ID[choice];
  const option = reads === undefined ? undefined : optionSaying(field, reads.exact, reads.within);
  return option === undefined ? undefined : { kind: 'option', option, sure: true };
}

type StartAnswer = Extract<Standing, { topic: 'start' }>;
type SalaryAnswer = Extract<Standing, { topic: 'salary' }>;

const pad = (number: number) => String(number).padStart(2, '0');

/**
 * The day a start answer means, in the person's own time: today, two weeks on, a month on (the
 * month's last day when it has no such date: from 31 January, the end of February), or the day
 * they picked.
 */
function startDay(answer: StartAnswer, today: Date): string {
  if (answer.choice === 'date') return answer.date ?? '';
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (answer.choice === 'two-weeks') day.setDate(day.getDate() + 14);
  if (answer.choice === 'month') {
    const month = (day.getMonth() + 1) % 12;
    day.setMonth(day.getMonth() + 1);
    if (day.getMonth() !== month) day.setDate(0);
  }
  return `${String(day.getFullYear())}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** How a list words each start: "Immediately", "Within 2 weeks", "1 month". */
const STARTS: Readonly<Partial<Record<StartAnswer['choice'], RegExp>>> = {
  now: /\b(immediately|immediate|asap|as soon as possible|right away|now|no notice)\b/,
  'two-weeks': /\b(2|two) weeks?\b|\b14 days\b|\bfortnight\b/,
  month: /\b(1|one) month\b|\b(30|31) days\b|\b(4|four) weeks\b/,
};

/**
 * A start fitted to its field: the day in a date or month field, the option that says it in a
 * list, or the words they chose in a text field. A day they picked has no option to say it.
 */
/** An option that compares rather than says a time: "More than 2 weeks", "Less than 1 month". */
const COMPARES = /\b(more|over|longer|greater|beyond|less|under|fewer|shorter|after|at least)\b/;

function startFit(field: Field, answer: StartAnswer, today: Date): Fit | undefined {
  if (field.locked) return undefined;
  // A day they picked that has since passed is no answer now: they're asked.
  const day = startDay(answer, today);
  if (answer.choice === 'date' && day < startDay({ ...answer, choice: 'now' }, today)) {
    return undefined;
  }
  if (field.kind === 'date' || field.kind === 'month') return fit(field, day);
  if (LISTS.has(field.kind)) {
    const pattern = STARTS[answer.choice];
    if (pattern === undefined) return undefined;
    // "More than 2 weeks" isn't two weeks.
    const says = new RegExp(`^(?!.*${COMPARES.source}).*(?:${pattern.source})`);
    const option = optionSaying(field, says, says);
    return option === undefined ? undefined : { kind: 'option', option, sure: true };
  }
  return fit(field, answerWords(answer));
}

/**
 * A salary range fitted: in a text field, in the words it was saved with ("£45,000 to £55,000 a
 * year"). A single number or a list of bands is the person's to choose from their range, and
 * "decide per job" is theirs each time.
 */
function salaryFit(field: Field, answer: SalaryAnswer): Fit | undefined {
  if (answer.choice !== 'range') return undefined;
  return ['text', 'longText', 'editable'].includes(field.kind)
    ? fit(field, answerWords(answer))
    : undefined;
}

/** Which saved answer a never-guessed topic is answered by, where one is. */
const topicOf: Partial<Record<NeverGuessed, Standing['topic']>> = {
  relocation: 'moving',
  gender: 'gender',
  ethnicity: 'ethnicity',
  disability: 'disability',
  'veteran-status': 'veteran',
  'start-date': 'start',
  salary: 'salary',
};

/**
 * The saved answer a never-guessed topic is answered by, where one is. Whether they're
 * transgender has none of its own yet: "prefer not to say" to their gender declines it too, as it
 * did while it was read as a gender question, but their gender itself says nothing about it.
 */
function savedFor(topic: NeverGuessed, saved: readonly Standing[]): Standing | undefined {
  if (topic === 'transgender') {
    const gender = saved.find((each) => each.topic === 'gender');
    return gender?.choice === 'not-say' ? gender : undefined;
  }
  return saved.find((each) => each.topic === topicOf[topic]);
}

/**
 * The saved answer a never-guessed question is answered by, in words: "Yes" or "No" where a yes
 * or a no is what goes in (the right to work in the country the question names, and moving for
 * a job), else what they chose ("Prefer not to say", "In two weeks"). Nothing where none is saved.
 * For a list a run opens to find the choice that says it, so the person sees what it's chosen by
 * before it opens.
 */
export function savedWords(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
  workIn: readonly string[] | null,
  jobIn: readonly string[] = [],
): string | undefined {
  if (askedInAnotherLanguage(field)) return undefined;
  if (topic === 'work-authorization' || topic === 'visa-sponsorship') {
    const answer = workRightsAnswer(topic, askedIn(field), workIn, saved, jobIn);
    return answer === undefined ? undefined : answer ? 'Yes' : 'No';
  }
  const answer = savedFor(topic, saved);
  if (answer?.topic === 'moving') return answer.choice === 'yes' ? 'Yes' : 'No';
  return answer === undefined ? undefined : answerWords(answer);
}

/**
 * Whether the person saved an answer to a never-guessed question that one of a list's choices
 * could say: the right to work by the country the question names, the rest by their topic. A run
 * asks before it opens a list to see its choices, so no list is opened for nothing. None says a
 * salary, which is theirs to choose from their range in a list, or a day they picked, and a
 * question about a protected veteran isn't answered by being one.
 */
export function listCouldTake(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
  workIn: readonly string[] | null,
  jobIn: readonly string[] = [],
): boolean {
  if (askedInAnotherLanguage(field)) return false;
  if (topic === 'work-authorization' || topic === 'visa-sponsorship') {
    return workRightsAnswer(topic, askedIn(field), workIn, saved, jobIn) !== undefined;
  }
  const answer = savedFor(topic, saved);
  if (answer === undefined || answer.topic === 'salary') return false;
  if (answer.topic === 'start') return answer.choice !== 'date';
  if (answer.topic === 'veteran') return answer.choice !== 'yes' || !asksProtected(field);
  return true;
}

/**
 * A never-guessed question answered from what the person saved, and fitted to its field, with no
 * model (SPEC 2.3, 2.4): the right to work and sponsorship as a yes or a no, by the country the
 * question names; whether they'd move for a job; their gender, ethnicity, disability and veteran
 * status as they chose to say them. Nothing, so the person is asked, when they saved no answer,
 * the answer is theirs to give each time, the question is asked in another language
 * (`askedInAnotherLanguage`), or the form has no one option that says it. `today` is when a start
 * of "right away" or "in two weeks" counts from; `jobIn`, where the job is posted, for a question
 * about the right to work that names no country.
 */
export function savedFit(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
  workIn: readonly string[] | null,
  today: Date = new Date(),
  jobIn: readonly string[] = [],
): Fit | undefined {
  if (askedInAnotherLanguage(field)) return undefined;
  if (topic === 'work-authorization' || topic === 'visa-sponsorship') {
    const answer = workRightsAnswer(topic, askedIn(field), workIn, saved, jobIn);
    return answer === undefined ? undefined : fitYesNo(field, answer);
  }
  const answer = savedFor(topic, saved);
  if (answer === undefined) return undefined;
  switch (answer.topic) {
    case 'moving':
      return fitYesNo(field, answer.choice === 'yes');
    case 'gender':
    case 'ethnicity':
      return selfId(field, answer);
    case 'disability':
      return selfId(field, answer, 'disability');
    case 'veteran':
      return selfId(field, answer, 'veteran');
    case 'start':
      return startFit(field, answer, today);
    case 'salary':
      return salaryFit(field, answer);
    // The right to work is answered above, by the country asked about.
    case 'work':
    case 'elsewhere':
      return undefined;
  }
}
