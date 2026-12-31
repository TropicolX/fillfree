import { answerWords, type Standing } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { askedInAnotherLanguage, type NeverGuessed } from './classify';
import { askedIn, fit, fitYesNo, OPTION_KINDS, optionSaying, type Fit } from './fit';
import { asksWhatTheyEarn, asksWhenAJobBegan } from './now-or-wanted';
import { isSelfIdAnswered, selfIdCouldTake, selfIdFit, selfIdWords } from './self-id';
import { workRightsAnswer } from './work-rights';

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

/** An option that compares rather than says a time: "More than 2 weeks", "Less than 1 month". */
const COMPARES = /\b(more|over|longer|greater|beyond|less|under|fewer|shorter|after|at least)\b/;

/**
 * A start fitted to its field: the day in a date or month field or a box for words that asks
 * for a date, the option that says it in a list, or the words they chose in a text field. A day
 * they picked has no option to say it.
 */
function startFit(field: Field, answer: StartAnswer, today: Date): Fit | undefined {
  if (field.locked) return undefined;
  // A day they picked that has since passed is no answer now: they're asked.
  const day = startDay(answer, today);
  if (answer.choice === 'date' && day < startDay({ ...answer, choice: 'now' }, today)) {
    return undefined;
  }
  if (field.kind === 'date' || field.kind === 'month') return fit(field, day);
  if (OPTION_KINDS.has(field.kind)) {
    const pattern = STARTS[answer.choice];
    if (pattern === undefined) return undefined;
    // "More than 2 weeks" isn't two weeks.
    const says = new RegExp(`^(?!.*${COMPARES.source}).*(?:${pattern.source})`);
    const option = optionSaying(field, says, says);
    return option === undefined ? undefined : { kind: 'option', option, sure: true };
  }
  // A box for words whose placeholder says how to write a date ("MM/DD/YYYY") takes the day.
  return fit(field, field.limits.format === undefined ? answerWords(answer) : day);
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

/** Which saved answer a never-guessed topic is answered by, where one is, self-ID's aside. */
const topicOf: Partial<Record<NeverGuessed, Standing['topic']>> = {
  relocation: 'moving',
  'start-date': 'start',
  salary: 'salary',
};

/**
 * The saved answer a never-guessed question is answered by, where one is, self-ID's aside. What
 * they'd like never answers for what they have: a question on what they earn now, or when the job
 * they have began, is theirs.
 */
function savedFor(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): Standing | undefined {
  if (topic === 'salary' && asksWhatTheyEarn(field)) return undefined;
  if (topic === 'start-date' && asksWhenAJobBegan(field)) return undefined;
  return saved.find((each) => each.topic === topicOf[topic]);
}

/**
 * The salary range they saved, in words, where a field that asks for one can't take it: none where
 * they decide it per job, or saved nothing.
 */
export function savedRange(
  field: Field,
  topic: NeverGuessed,
  saved: readonly Standing[],
): string | undefined {
  if (askedInAnotherLanguage(field)) return undefined;
  const answer = savedFor(field, topic, saved);
  return answer?.topic === 'salary' && answer.choice === 'range' ? answerWords(answer) : undefined;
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
  if (isSelfIdAnswered(topic)) return selfIdWords(field, topic, saved);
  const answer = savedFor(field, topic, saved);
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
  if (isSelfIdAnswered(topic)) return selfIdCouldTake(field, topic, saved);
  const answer = savedFor(field, topic, saved);
  if (answer === undefined || answer.topic === 'salary') return false;
  if (answer.topic === 'start') return answer.choice !== 'date';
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
  if (isSelfIdAnswered(topic)) return selfIdFit(field, topic, saved);
  const answer = savedFor(field, topic, saved);
  if (answer?.topic === 'moving') return fitYesNo(field, answer.choice === 'yes');
  if (answer?.topic === 'start') return startFit(field, answer, today);
  if (answer?.topic === 'salary') return salaryFit(field, answer);
  return undefined;
}
