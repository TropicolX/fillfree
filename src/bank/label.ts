/** The longest a label is, as the bank keeps one (`BankEntry`). */
export const LABEL_LONGEST = 120;

/** Some words as an entry's label: as they are where they fit, else cut at a word, with "…". */
export function labelOf(words: string): string {
  const one = words.trim();
  return one.length <= LABEL_LONGEST
    ? one
    : `${one.slice(0, LABEL_LONGEST - 1).replace(/\s+\S*$/, '')}…`;
}

/**
 * A label as a name is shown, on the Stories page and in the skill check: starting with a capital
 * ("Moved the passengers up"), as one made from a fact starts as the fact does, in lower case. A
 * first word with a capital of its own ("iPhone") is left as it is.
 */
export function asName(label: string): string {
  const [first = ''] = label.split(' ');
  return /^\p{Ll}/u.test(first) && !/\p{Lu}/u.test(first)
    ? `${label.charAt(0).toUpperCase()}${label.slice(1)}`
    : label;
}
