import { countryCodeOf } from '../bank/standing';
import { sameDegree } from './degrees';
import type { Field, FieldOption } from '../page/snapshot/fields';
import type { Place } from './place';

/**
 * What to put in a field for a value: words to type, or one of its options. Not sure, when the
 * value had to be bent to fit, as a year and month written as a whole date. Words that are where
 * the person is carry the place's parts too, for a list of a site's own places: it's searched by
 * the town, and the place picked from it by its parts (`placeAmong`). Words a person picked
 * from what a typeahead offered for their search carry the search too: it's typed, and only
 * the option that says exactly those words is taken. A school's name says that's what it is
 * (`school`), for a list of schools to be searched for it (`schools.ts`), and an option taken for one
 * the list doesn't have says so (`other`).
 */
export type Fit =
  | {
      kind: 'text';
      text: string;
      sure: boolean;
      place?: Place;
      search?: string;
      school?: true;
    }
  | { kind: 'option'; option: FieldOption; sure: boolean; other?: true }
  /** A lone box ticked: a job's "I currently work here", for the job the profile has no end for. */
  | { kind: 'tick'; sure: boolean }
  /** A group's boxes ticked, each named: a saved self-ID answer in "tick all that apply". */
  | { kind: 'ticks'; options: FieldOption[]; sure: boolean };

/**
 * What a fit puts in, in words: what's typed, the option's label, "Ticked", as the page says of a
 * box it ticked (`TICKED`), or the boxes' labels.
 */
export function fitWords(fitted: Fit): string {
  if (fitted.kind === 'text') return fitted.text;
  if (fitted.kind === 'option') return fitted.option.label;
  if (fitted.kind === 'ticks') return fitted.options.map(({ label }) => label).join(', ');
  return 'Ticked';
}

/**
 * A phone's calling code ("+1") fitted to a field: typed as it is into a box for words, or the
 * option that says it ("United States (+1)", "+1"). Where several options say it, the one that
 * names `country`, else none: a list that has the US and Canada both at +1 is the person's to
 * choose from when the profile names neither.
 */
export function dialFit(field: Field, code: string, country?: string): Fit | undefined {
  if (!OPTION_KINDS.has(field.kind) || field.options.length === 0) return fit(field, code);
  const says = new RegExp(`\\+\\s?${code.replace('+', '')}(?!\\d)`);
  const withCode = field.options.filter(
    (option) => says.test(option.label) || says.test(option.value),
  );
  const wanted = country === undefined ? undefined : countryCodeOf(country);
  const named = (option: FieldOption) =>
    wanted !== undefined &&
    countryCodeOf(option.label.replace(/\(?\+\s?\d+\)?/, '').trim()) === wanted;
  const chosen = withCode.length === 1 ? withCode[0] : withCode.find(named);
  return chosen === undefined ? undefined : { kind: 'option', option: chosen, sure: true };
}

/** Fields typed into as they are. */
const TEXT_KINDS = new Set(['text', 'email', 'tel', 'url', 'longText', 'editable']);

/** Fields answered by picking one of their options. */
export const OPTION_KINDS = new Set(['select', 'combobox', 'listbox', 'choice']);

/** Everything a field asks with: its label, its group's question and its hint. */
export const askedIn = (field: Field) =>
  [field.label, field.group, field.hint].filter(Boolean).join(' ');

/**
 * The one option that says an answer: a label that is exactly it first, so "Man" wins over
 * "Transgender man"; else the one label that holds it. Nothing when none does, or several do
 * equally, which leaves it to the person.
 */
export function optionSaying(field: Field, exact: RegExp, within: RegExp): FieldOption | undefined {
  const labelled = field.options.map((option) => ({ option, label: plain(option.label) }));
  for (const pattern of [exact, within]) {
    const [first, ...more] = labelled.filter(({ label }) => label !== '' && pattern.test(label));
    if (first !== undefined) return more.length === 0 ? first.option : undefined;
  }
  return undefined;
}

/**
 * Letters that aren't a plain letter with a mark, so taking marks off leaves them as they are,
 * in the plain letters they're written with: a resume's "Tromsø" is a site's "Tromso", and
 * "Straße" is "Strasse".
 */
const LETTERS: Readonly<Record<string, string>> = {
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  ł: 'l',
  đ: 'd',
  þ: 'th',
  ı: 'i',
};

/** Whether a text is in plain letters alone, as most are: those are quicker to read. */
const isPlain = (text: string) => /^[ -~\s]*$/.test(text);

/** Text as options are compared: no accents, no case, no punctuation, single spaces. */
export const plain = (text: string): string => {
  const bare = isPlain(text)
    ? text.toLowerCase()
    : text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[øæœßłđþı]/g, (letter) => LETTERS[letter] ?? letter);
  // Most of the others are plain without their accents.
  return bare.replace(isPlain(bare) ? /[^a-z\d]+/g : /[^\p{L}\p{N}]+/gu, ' ').trim();
};

/** The words of a text so. */
export const plainWords = (text: string): string[] =>
  isPlain(text)
    ? (text.toLowerCase().match(/[a-z\d]+/g) ?? [])
    : plain(text).split(' ').filter(Boolean);

/** Words that only ask for a choice, or none at all: "Select…", "--", "Choose an option". */
export const asksToChoose = (words: string) =>
  plain(words) === '' || /^(select|choose|pick|please select)\b/.test(plain(words));

/**
 * An option that only asks to pick one: "Select…", "--", "Choose an option", one with no value
 * (as HTML marks "no choice yet"), or nothing.
 */
export const isPlaceholder = (option: FieldOption) =>
  option.value === '' || asksToChoose(option.label);

/**
 * What a box for a calling code calls it, in the languages forms are often in: "Phone prefix",
 * "Ländervorwahl", "Indicatif". One for a number that has the code in it says so before the word:
 * "Phone (with country code)". Any other counts as the code's own box, which is left as it is.
 */
const A_CODE =
  /\b(\w*(code|kode?|vorwahl|netnummer)|codigo|codice|land(en)?nummer|prefix\w*|prefijo|prefisso|indicati\w+)\b/;
const WITH_A_CODE = /\b(with|incl\w*|inkl\w*|mit|avec|con|com|med|met)\b/;
const asksForACode = (label: string): boolean => {
  const said = plain(label);
  const at = said.search(A_CODE);
  return at !== -1 && !WITH_A_CODE.test(said.slice(0, at));
};

/**
 * The country's calling code a phone's box holds and nothing else ("+47"), as a site with a list
 * of countries beside the box starts it: the number is still to come. Nothing for a box that asks
 * for the code itself.
 */
export const codeAlone = ({ kind, label, value, limits }: Field): string | undefined =>
  kind === 'tel' &&
  typeof value === 'string' &&
  /^\+\d{1,3}$/.test(value.trim()) &&
  !asksForACode(label) &&
  limits.autocomplete?.includes('country-code') !== true
    ? value.trim()
    : undefined;

/**
 * Whether a number leaves out the calling code its box starts on. It would be read as another
 * country's there: which country it's in is the person's to say.
 */
export const lacksItsCode = (field: Field, number: string): boolean =>
  codeAlone(field) !== undefined && !/^\(?\s*\+\s*\d/.test(number.trim());

/**
 * Whether a field holds something already: words, a tick, or a choice that's more than "Select…"
 * (a list's value is its chosen option's words, a placeholder's too), or than a phone's calling
 * code. Nothing in it is ever replaced, since the page can't tell the person's own input from a
 * default.
 */
export const holdsValue = (field: Field): boolean => {
  if (field.options.length > 0) {
    return field.options.some((option) => option.chosen && !isPlaceholder(option));
  }
  return Array.isArray(field.value)
    ? field.value.length > 0
    : typeof field.value === 'string'
      ? field.value.trim() !== '' && codeAlone(field) === undefined
      : field.value;
};

/** Whether words can be typed into a field of this kind, as `fit` gives them to one. */
export const takesText = (field: Field): boolean =>
  TEXT_KINDS.has(field.kind) || ['number', 'date', 'month', 'combobox'].includes(field.kind);

/**
 * The option a value names: by its words, or for a country by its code, so "UK" picks "United
 * Kingdom" and "Sweden" picks an option whose value is "SE". Never a placeholder.
 */
function optionFor(field: Field, value: string): FieldOption | undefined {
  const options = field.options.filter((option) => !isPlaceholder(option));
  const wanted = plain(value);
  const same = options.find(
    (option) => plain(option.label) === wanted || plain(option.value) === wanted,
  );
  if (same !== undefined) return same;
  const country = countryCodeOf(value);
  if (country === undefined) return sameDegree(options, (option) => option.label, value);
  return options.find(
    (option) =>
      countryCodeOf(option.label) === country || option.value.trim().toUpperCase() === country,
  );
}

/** A date written as the page's date field takes it, and whether a day or month was made up. */
function asDate(value: string): { text: string; sure: boolean } | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { text: value, sure: true };
  if (/^\d{4}-\d{2}$/.test(value)) return { text: `${value}-01`, sure: false };
  if (/^\d{4}$/.test(value)) return { text: `${value}-01-01`, sure: false };
  return undefined;
}

/** A month written as the page's month field takes it. */
function asMonth(value: string): { text: string; sure: boolean } | undefined {
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return { text: value.slice(0, 7), sure: true };
  if (/^\d{4}$/.test(value)) return { text: `${value}-01`, sure: false };
  return undefined;
}

/**
 * A date as the profile keeps one (2021, 2021-04, 2021-04-09) written in a box for words the way
 * its placeholder asks ("MM/YYYY"). A month or a day the date doesn't have is written as its
 * first, and then fillfree isn't sure of it. Nothing for words that aren't such a date.
 */
function asFormatted(value: string, format: string): { text: string; sure: boolean } | undefined {
  const date = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(value);
  if (date === null) return undefined;
  const [, year = '', month, day] = date;
  let sure = true;
  const text = format.replace(/YYYY|YY|MM|DD/g, (part) => {
    if (part === 'YYYY') return year;
    if (part === 'YY') return year.slice(2);
    const known = part === 'MM' ? month : day;
    if (known === undefined) sure = false;
    return known ?? '01';
  });
  return { text, sure };
}

/** Whether a date or month is within the page's own limits, compared as written. */
const withinLimits = (field: Field, text: string) =>
  (field.limits.min === undefined || text >= field.limits.min) &&
  (field.limits.max === undefined || text <= field.limits.max);

/** An amount as a person writes one: "52,000", "£52,000", "SEK 52,000", "₹12,00,000", "$25.50". */
const AMOUNT =
  /^(?:(?:[A-Z]{0,3}\p{Sc}|[A-Z]{3})\s?)?(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:\.\d{1,2})?$/u;

/**
 * What to put in a field for a value, or nothing when it doesn't fit: a locked field, a password,
 * a file, a box to tick, a value longer than the field takes (never cut short), a number field
 * for words, a date outside the page's limits, or a list with no option that names it.
 */
export function fit(field: Field, value: string): Fit | undefined {
  const text = value.trim();
  if (field.locked || text === '') return undefined;
  if (TEXT_KINDS.has(field.kind)) {
    if (lacksItsCode(field, text)) return undefined;
    // A date goes in as the box's placeholder writes one, where it says.
    const written =
      field.limits.format === undefined ? undefined : asFormatted(text, field.limits.format);
    const words = written ?? { text, sure: true };
    const longest = field.limits.maxLength;
    return longest !== undefined && words.text.length > longest
      ? undefined
      : { kind: 'text', ...words };
  }
  if (field.kind === 'number') {
    // An amount as it's said, "£52,000", goes in as the number it is.
    const said = AMOUNT.test(text) ? text.replace(/[^\d.]/g, '') : text;
    // Within the page's own limits too, compared as numbers: "9" is under "10".
    const number = Number(said);
    const { min, max } = field.limits;
    const within =
      (min === undefined || min === '' || number >= Number(min)) &&
      (max === undefined || max === '' || number <= Number(max));
    return /^-?\d+(\.\d+)?$/.test(said) && within
      ? { kind: 'text', text: said, sure: true }
      : undefined;
  }
  // A time, a week or a date with a time is read as a date, but takes none of a date's forms.
  if (
    field.kind === 'date' &&
    ['time', 'week', 'datetime-local'].includes(field.limits.inputType ?? '')
  ) {
    return undefined;
  }
  if (field.kind === 'date' || field.kind === 'month') {
    // A date picker's box for words takes a day as the picker writes one.
    const typed = field.limits.inputType === 'text' ? field.limits.format : undefined;
    const native = field.kind === 'date' ? asDate(text) : asMonth(text);
    const written = typed === undefined ? native : asFormatted(text, typed);
    return written !== undefined && withinLimits(field, written.text)
      ? { kind: 'text', ...written }
      : undefined;
  }
  if (OPTION_KINDS.has(field.kind)) {
    // A combobox shows its options only once typed into: the words to type, and its option is
    // picked then.
    if (field.kind === 'combobox' && field.options.length === 0) {
      // A date to type goes in as the box's placeholder writes one, as in any box for words.
      const written =
        field.limits.format === undefined ? undefined : asFormatted(text, field.limits.format);
      return { kind: 'text', ...(written ?? { text, sure: true }) };
    }
    const option = optionFor(field, text);
    return option === undefined ? undefined : { kind: 'option', option, sure: true };
  }
  return undefined;
}

/**
 * A yes or a no fitted to its field: the one option that starts with it ("Yes", "No, I will need
 * sponsorship"), or the word in a text field. Nothing when the list has no such option or more
 * than one, or for a locked field or a box to tick, whose meaning the fill step decides.
 */
export function fitYesNo(field: Field, yes: boolean): Fit | undefined {
  if (field.locked) return undefined;
  if (TEXT_KINDS.has(field.kind)) {
    // The word, or its letter where only that fits ("Y/N" in one character), never cut short to
    // fit otherwise.
    const longest = field.limits.maxLength ?? Infinity;
    const text = [yes ? 'Yes' : 'No', yes ? 'Y' : 'N'].find((each) => each.length <= longest);
    return text === undefined ? undefined : { kind: 'text', text, sure: true };
  }
  if (!OPTION_KINDS.has(field.kind)) return undefined;
  // "Y" or "N" only as the whole label: "N/A" isn't a no.
  const word = yes ? /^(yes\b|y$|true\b)/ : /^(no\b|n$|false\b)/;
  const [option, ...more] = field.options.filter(
    (each) => !isPlaceholder(each) && word.test(plain(each.label)),
  );
  return option === undefined || more.length > 0
    ? undefined
    : { kind: 'option', option, sure: true };
}

/**
 * Whether a file input says it takes a file, by its `accept` list: an ending (".pdf"), a media
 * type ("application/pdf") or a family of them ("image/*"). An input that lists nothing takes any.
 */
export function accepts(accept: string | undefined, file: { name: string; type: string }): boolean {
  const listed = (accept ?? '')
    .split(',')
    .map((each) => each.trim().toLowerCase())
    .filter(Boolean);
  if (listed.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return listed.some((each) =>
    each.startsWith('.')
      ? name.endsWith(each)
      : each.endsWith('/*')
        ? type.startsWith(each.slice(0, -1))
        : type === each,
  );
}
