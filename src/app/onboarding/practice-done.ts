/**
 * What a practice run came to, for practice done (SPEC 4.1, step 8), every number real: how long it
 * took, what fillfree filled, and what the person answered on the run and saved. Counted as the
 * panel counts them, so the two screens agree.
 */
export interface PracticeOutcome {
  /** From "Fill it" to "Submit application", in whole seconds; none when it was never filled. */
  seconds: number | undefined;
  /**
   * Fields fillfree filled, from the profile and the answers saved before (what's true about the
   * person, SPEC 2.4), each once: the panel's "Filled 9 of 10 fields".
   */
  filled: number;
  /** The person's answers on this run, saved for next time: the why card's. */
  fromYou: number;
  /** The application as it went: its job and a few of its answers, for the stamp to land on. */
  sent: { job: string; rows: { label: string; value: string }[] };
}

/**
 * The practice application's questions shown on practice done's picture of it, shortened; the
 * answer in the person's words by its first sentence.
 */
const SHOWN = [
  { asked: ['First name', 'Last name'], label: 'Name' },
  { asked: ['Email'], label: 'Email' },
  {
    asked: ['Will you now or in the future need visa sponsorship to work in the UK?'],
    label: 'Visa sponsorship for the UK',
  },
  {
    asked: ['What are you looking for in your next role?'],
    label: 'What you’re looking for',
    opening: true,
  },
];

const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });

/**
 * Words so far that end on a title's stop or an initial's ("a Sr.", "the U.S."), with no line
 * after it. The segmenter ends a sentence there whenever a capital follows, as in "a Sr. Designer
 * role", so the sentence goes on.
 */
const STOPPED_SHORT =
  /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Sr|Jr|St|Prof|vs|[A-Za-z](?:\.[A-Za-z])*)\.[^\S\n]*$/;

/**
 * A longer answer's first sentence, which is what its box on the picture has room for. Cut there,
 * not where two lines run out, so the box never ends on a full stop with the cut's "…" after it,
 * read as four dots: a sentence that fits shows whole, and one that doesn't is cut inside it.
 */
export function firstSentence(answer: string): string {
  let sentence = '';
  for (const { segment } of SENTENCES.segment(answer)) {
    sentence += segment;
    if (!STOPPED_SHORT.test(sentence)) break;
  }
  return sentence.trim();
}

/**
 * A few of the practice application's answers, as it was submitted, read from its controls by their
 * labels: the name, the email, sponsorship and what they're looking for, each only when answered.
 */
export function sentRows(form: HTMLFormElement): { label: string; value: string }[] {
  const valueOf = (asked: string) => {
    const label = [...form.querySelectorAll('label')].find(
      (each) => each.textContent.trim() === asked,
    );
    const control = label?.control;
    return control instanceof HTMLInputElement ||
      control instanceof HTMLSelectElement ||
      control instanceof HTMLTextAreaElement
      ? control.value.trim()
      : '';
  };
  return SHOWN.map(({ asked, label, opening }) => {
    const value = asked
      .map(valueOf)
      .filter((each) => each !== '')
      .join(' ');
    return { label, value: opening === true ? firstSentence(value) : value };
  }).filter(({ value }) => value !== '');
}

/** "1 second.", "12 seconds." */
export const secondsWords = (seconds: number): string =>
  `${String(seconds)} ${seconds === 1 ? 'second' : 'seconds'}.`;

/**
 * What came of it, in numbers that are all real: "9 fields filled for you, and 1 answer from you.
 * Nothing was sent: it was practice."
 */
export function outcomeWords({
  filled,
  fromYou,
}: Pick<PracticeOutcome, 'filled' | 'fromYou'>): string {
  const fields = `${String(filled)} ${filled === 1 ? 'field' : 'fields'} filled for you`;
  const yours = `, and ${String(fromYou)} ${fromYou === 1 ? 'answer' : 'answers'} from you, kept for next time`;
  return `${fields}${fromYou === 0 ? '' : yours}. Nothing was sent: it was practice.`;
}

/** Whole seconds between two `performance.now()` readings, one at the least. */
export const secondsBetween = (from: number, to: number): number =>
  Math.max(1, Math.round((to - from) / 1000));
