/**
 * The days a CSV's "Applied on" column gives, as sheets and trackers write them (DESIGN.md
 * section 7, "Importing applications from a CSV"): 2026-12-03, Notion's December 3, 2026, 3
 * December 2026, and in numbers either way round, 03/04/2026.
 */

/** Which comes first in a day written in numbers: the day (3 April) or the month (4 March). */
export type Order = 'day' | 'month';

const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|' +
  'sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const ISO = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/u;
const NUMBERS = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/u;
const MONTH_FIRST = new RegExp(
  `\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?!\\d)`,
  'iu',
);
const DAY_FIRST = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})\\.?,?\\s+(\\d{4})(?!\\d)`,
  'iu',
);

/** January is 1, by its first three letters. */
const monthNamed = (name: string): number =>
  'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(name.slice(0, 3).toLowerCase()) / 3 + 1;

/** The day as 2026-12-03, where it's one the calendar has. */
function calendarDay(year: number, month: number, date: number): string | undefined {
  const day = new Date(year, month - 1, date);
  if (day.getFullYear() !== year || day.getMonth() !== month - 1 || day.getDate() !== date) {
    return undefined;
  }
  return [String(year), String(month).padStart(2, '0'), String(date).padStart(2, '0')].join('-');
}

/** A day written in numbers: its two parts before the year, and the year, 26 being 2026. */
function numbersIn(text: string): { first: number; second: number; year: number } | undefined {
  const written = NUMBERS.exec(text);
  if (written === null) return undefined;
  const [, first = '', , second = '', year = ''] = written;
  return {
    first: Number(first),
    second: Number(second),
    year: year.length === 2 ? 2000 + Number(year) : Number(year),
  };
}

/** A day with its month named, whichever comes first; of a range or a list, the first. */
function namedIn(text: string): string | undefined {
  const monthFirst = MONTH_FIRST.exec(text);
  const dayFirst = DAY_FIRST.exec(text);
  if (monthFirst !== null && (dayFirst === null || monthFirst.index <= dayFirst.index)) {
    const [, month = '', date = '', year = ''] = monthFirst;
    return calendarDay(Number(year), monthNamed(month), Number(date));
  }
  if (dayFirst === null) return undefined;
  const [, date = '', month = '', year = ''] = dayFirst;
  return calendarDay(Number(year), monthNamed(month), Number(date));
}

/**
 * The day a cell gives, as 2026-12-03, a time after it dropped; none where it doesn't read as a
 * day the calendar has. A day in numbers is read in the order given.
 */
export function dayIn(text: string, order: Order): string | undefined {
  const cell = text.trim();
  const iso = ISO.exec(cell);
  if (iso !== null) {
    const [, year = '', month = '', date = ''] = iso;
    return calendarDay(Number(year), Number(month), Number(date));
  }
  const numbers = numbersIn(cell);
  if (numbers !== undefined) {
    const { first, second, year } = numbers;
    return order === 'day' ? calendarDay(year, second, first) : calendarDay(year, first, second);
  }
  return namedIn(cell);
}

/** What a column's days in numbers say of their order: said by a part past 12, or asked. */
export type OrderFound = { said: Order } | { asked: string };

/**
 * The order a column's days in numbers are written in, where a part past 12 says it (the more
 * of them, where both are found); else one that reads both ways, to ask about. None where no
 * day is written in numbers, or each reads the same both ways (03/03/2026).
 */
export function orderIn(cells: readonly string[]): OrderFound | undefined {
  let dayFirst = 0;
  let monthFirst = 0;
  let asked: string | undefined;
  for (const cell of cells) {
    const numbers = numbersIn(cell.trim());
    if (numbers === undefined || numbers.first === numbers.second) continue;
    if (numbers.first > 12 && numbers.second <= 12) dayFirst += 1;
    else if (numbers.second > 12 && numbers.first <= 12) monthFirst += 1;
    else if (numbers.first <= 12 && numbers.second <= 12) asked ??= cell.trim();
  }
  if (dayFirst > monthFirst) return { said: 'day' };
  if (monthFirst > dayFirst) return { said: 'month' };
  return asked === undefined ? undefined : { asked };
}

/** The order the browser's language writes a day in numbers. */
export function orderOfLanguage(language?: string): Order {
  const parts = new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(new Date(2026, 3, 5));
  const at = (type: Intl.DateTimeFormatPartTypes) => parts.findIndex((part) => part.type === type);
  return at('day') < at('month') ? 'day' : 'month';
}
