/*
 * Boxes for words that turn out to take only a number. Nothing on them says so: Workable's box for
 * a number is a plain text one whose script keeps the figures of what's typed and drops the rest,
 * so "£45,000 to £55,000 a year" becomes 4,500,055,000. One is known only once words have gone in
 * and come back as a number, and is read as a number field from then on.
 */

/** A number by itself, as a page may write one: "52,000", "€52.000,50", "-5", "25.5". */
const NUMBER = /^(\p{Sc}\s?)?-?(\d{1,3}([.,'’\s]\d{3})+|\d+)([.,]\d+)?(\s?\p{Sc})?$/u;

/** Its value, the last mark being the decimal's where one or two figures follow it. */
function valueOf(number: string): number {
  const [, whole = '', cents = '0'] =
    /^(.*?)(?:[.,](\d{1,2}))?$/u.exec(number.replace(/[\p{Sc}\s-]/gu, '')) ?? [];
  return Number(`${whole.replace(/\D/g, '')}.${cents}`);
}

/** Words, or amounts of money or a number with a mark in it: more than figures in a row say. */
const SAYS_MORE = /[\p{L}\p{Sc}]|\d[.,]\d/u;

/** A phone as it's written: from its code or a bracket, or in three groups or more with dots. */
const PHONE = /^(?:[+(][\d\s().-]+|\d{2,4}(?:\.\d{2,4}){2,})$/;
const figures = (text: string) => text.replace(/\D/g, '');

/**
 * Whether a page kept only a number of what was put in its box, which said something else: words,
 * two amounts, or another number. A phone's own shape, or a mark of money left out, isn't that.
 */
export function keptOnlyANumber(given: string, kept: string): boolean {
  if (!NUMBER.test(kept.trim()) || !SAYS_MORE.test(given)) return false;
  if (PHONE.test(given.trim()) && figures(given) === figures(kept)) return false;
  return !NUMBER.test(given.trim()) || valueOf(given) !== valueOf(kept);
}

const known = new WeakSet<Element>();

/** Remembers a box as one that takes only a number. */
export const knowNumberBox = (box: Element): void => {
  known.add(box);
};

/** Whether a box has been found to take only a number. */
export const isNumberBox = (box: Element): boolean => known.has(box);
