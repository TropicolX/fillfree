/** When a role or a degree ran, as a profile keeps it: a year, or a year and month ("2021-04"). */
export interface DateRange {
  start: string | null;
  end: string | null;
  /** Still going ("2021 to now"); `end` is then null. */
  current: boolean;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A month as resumes write it, in full or short, and nothing else: "Novartis" is no November. */
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;

/** One end of a range: "2021", "Apr 2021", "April 2021", "04/2021", "2021-04". */
const POINT = String.raw`(?:${MONTH}\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4}-\d{2}|\d{4})`;
const RANGE = new RegExp(
  String.raw`^(${POINT})\s*(?:to|until|till|[-–—])\s*(${POINT}|now|present|today|current|ongoing)$`,
  'i',
);
const NOW = /^(now|present|today|current|ongoing)$/i;

/**
 * One end of a range as a profile keeps it ("2021", "2021-04"), from the forms resumes write
 * ("2021", "Apr 2021", "April 2021", "04/2021", "2021-04"), or undefined when it isn't a real date.
 */
export function readDate(text: string): string | undefined {
  const value = text.trim();
  const named = new RegExp(String.raw`^(${MONTH})\.?\s+(\d{4})$`, 'i').exec(value);
  const slashed = /^(\d{1,2})\/(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})$/.exec(value);
  const pad = (month: number) =>
    month >= 1 && month <= 12 ? String(month).padStart(2, '0') : undefined;
  if (named) {
    const month = pad(MONTHS.indexOf((named[1] ?? '').slice(0, 3).toLowerCase()) + 1);
    return month && `${named[2] ?? ''}-${month}`;
  }
  if (slashed) {
    const month = pad(Number(slashed[1]));
    return month && `${slashed[2] ?? ''}-${month}`;
  }
  if (iso) {
    const month = pad(Number(iso[2]));
    return month && `${iso[1] ?? ''}-${month}`;
  }
  return /^\d{4}$/.test(value) ? value : undefined;
}

/**
 * A date range as resumes write them ("2021 to now", "Jan 2020 – Mar 2022", "2017-2021", "since
 * 2021", or "Expected 2028" for a degree's end), or undefined when the text isn't one. Never guessed: what can't be read isn't a range.
 */
export function readRange(text: string): DateRange | undefined {
  const trimmed = text.trim().replace(/[()]/g, '');
  // A degree not finished yet gives the year it's expected: "Expected 2028", "Exp. May 2028".
  const expected = /^(?:expected|exp\.?|anticipated)\s+(.+)$/i.exec(trimmed);
  if (expected) {
    const end = readDate(expected[1] ?? '');
    return end ? { start: null, end, current: false } : undefined;
  }
  const since = /^since\s+(.+)$/i.exec(trimmed);
  if (since) {
    const start = readDate(since[1] ?? '');
    return start ? { start, end: null, current: true } : undefined;
  }
  const range = RANGE.exec(trimmed);
  if (range) {
    const start = readDate(range[1] ?? '');
    const endText = range[2] ?? '';
    if (start === undefined) return undefined;
    if (NOW.test(endText)) return { start, end: null, current: true };
    const end = readDate(endText);
    return end !== undefined && end >= start ? { start, end, current: false } : undefined;
  }
  const single = readDate(trimmed);
  return single ? { start: single, end: single, current: false } : undefined;
}

/** Text that holds a date range at its end ("Osaka\t2021 to now"): the range, and what's before. */
export function splitRange(text: string): { before: string; range: DateRange } | undefined {
  const GAP = /\t| {2,}| · | \| /g;
  for (const gap of text.matchAll(GAP)) {
    const range = readRange(text.slice(gap.index + gap[0].length).replace(GAP, ' '));
    // What comes before keeps its bars and dots, which can split a name from what it's made with
    // ("Tide Tables | Swift"); only its column gaps become spaces.
    if (range)
      return {
        before: text
          .slice(0, gap.index)
          .replace(/\t| {2,}/g, ' ')
          .trim(),
        range,
      };
  }
  const whole = readRange(text);
  return whole ? { before: '', range: whole } : undefined;
}
