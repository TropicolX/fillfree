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

/** The practice application's questions shown on practice done's picture of it, shortened. */
const SHOWN = [
  { asked: ['First name', 'Last name'], label: 'Name' },
  { asked: ['Email'], label: 'Email' },
  {
    asked: ['Will you now or in the future need visa sponsorship to work in the UK?'],
    label: 'Visa sponsorship for the UK',
  },
  { asked: ['What are you looking for in your next role?'], label: 'What you’re looking for' },
];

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
  return SHOWN.map(({ asked, label }) => ({
    label,
    value: asked
      .map(valueOf)
      .filter((value) => value !== '')
      .join(' '),
  })).filter(({ value }) => value !== '');
}

/** "1 second.", "12 seconds." */
export const secondsWords = (seconds: number): string =>
  `${String(seconds)} ${seconds === 1 ? 'second' : 'seconds'}.`;

/** The words after each of practice done's numbers, which read on from the number. */
export const statWords = {
  filled: (count: number) => (count === 1 ? 'field filled for you' : 'fields filled for you'),
  fromYou: (count: number) =>
    count === 1 ? 'answer from you, saved for next time' : 'answers from you, saved for next time',
  sent: 'sent anywhere: it was practice.',
};

/** Whole seconds between two `performance.now()` readings, one at the least. */
export const secondsBetween = (from: number, to: number): number =>
  Math.max(1, Math.round((to - from) / 1000));
