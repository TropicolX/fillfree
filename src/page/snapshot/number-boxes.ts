/*
 * Boxes for words that turn out to take only a number. Nothing on them says so: Workable's box for
 * a number is a plain text one whose script keeps the figures of what's typed and drops the rest,
 * so "£45,000 to £55,000 a year" becomes 4,500,055,000. One is known only once words have gone in
 * and come back as a number, and is read as a number field from then on.
 */

/** Money's own mark before an amount, "£", "US$", "SEK ", and after one. An ID's letters aren't. */
const BEFORE = String.raw`(?:[A-Z]{0,3}\p{Sc}\s?|[A-Z]{3}\s)`;
const AFTER = String.raw`(?:\s?\p{Sc}|\s[A-Z]{3})`;
/** One amount, as a person or a page may write it: "52,000", "€52.000,50", "₹12,00,000". */
const AMOUNT = new RegExp(
  String.raw`^${BEFORE}?-?(?:\d{1,3}(?:[.,'’\s]\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:[.,]\d+)?${AFTER}?$`,
  'u',
);

/** Its value, the last mark being the decimal's where one or two figures follow it. */
function valueOf(amount: string): number {
  const [, whole = '', cents = '0'] =
    /^(.*?)(?:[.,](\d{1,2}))?$/u.exec(amount.replace(/[^\d.,]/g, '')) ?? [];
  return Number(`${whole.replace(/\D/g, '')}.${cents}`);
}

/** Two amounts and a dash: one set apart, or a hyphen between two with marks. No phone's zero. */
const RANGE =
  /^[1-9][\d.,]*(?:\s?[–—]\s?|\s-\s)[1-9][\d.,]*$|^[1-9]\d*[.,]\d[\d.,]*-[1-9]\d*[.,]\d[\d.,]*$/;
/** Anything but figures and the marks an amount has. */
const NOT_FIGURES = /[^\p{Sc}\d.,'’\s]/u;
const figures = (text: string) => text.replace(/\D/g, '');

/** Whether all that's left of what was given is a number, its figures run together, or marks. */
const isNumberOf = (given: string, kept: string) =>
  AMOUNT.test(kept) || (!NOT_FIGURES.test(kept) && figures(given).startsWith(figures(kept)));

/**
 * Whether a page kept only a number of what was put in its box, which said something else: words,
 * two amounts, or another amount. Figures with marks that are neither, as in a phone, a date or an
 * ID, are the page's to write its own way.
 */
export function keptOnlyANumber(given: string, kept: string): boolean {
  const [said, left] = [given.trim(), kept.trim()];
  if (AMOUNT.test(said)) {
    return /[^\d\s-]/.test(said) && AMOUNT.test(left) && valueOf(said) !== valueOf(left);
  }
  return (
    left !== said && (/\p{L}|\p{Sc}/u.test(said) || RANGE.test(said)) && isNumberOf(said, left)
  );
}

const known = new WeakSet<Element>();

/** Remembers a box as one that takes only a number. */
export const knowNumberBox = (box: Element): void => {
  known.add(box);
};

/** Whether a box has been found to take only a number. */
export const isNumberBox = (box: Element): boolean => known.has(box);
