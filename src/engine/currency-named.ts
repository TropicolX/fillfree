/*
 * The currencies a question names, by their codes, their names and their signs, as the browser
 * knows them for every currency there is: "in EUR", "Canadian dollars", "(₦)", "R$".
 */

/** Signs the browser's list lacks: a country's own way to write what others share. */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  USD: ['US$'],
  CAD: ['C$'],
  AUD: ['AU$'],
  SGD: ['S$'],
  INR: ['Rs'],
  TRY: ['TL'],
  CNY: ['RMB'],
};
/** The codes told in small letters too, where any would catch "all", "top" and "try". */
const IN_SMALL = new Set(
  'usd eur gbp cad aud nzd sgd hkd chf sek nok dkk pln czk inr ngn kes ghs zar aed brl mxn jpy cny'.split(
    ' ',
  ),
);
/** Nouns of money that are everyday words by themselves: "a real challenge", "won". */
const EVERYDAY = new Set('gold mark marks real reals won'.split(' '));

interface Names {
  /** What can be written, and the currencies each can mean: "$" is any dollar. */
  means: ReadonlyMap<string, ReadonlySet<string>>;
  /** Codes and signs, looked for as they're written; names, in small letters. */
  written: RegExp;
  said: RegExp;
}

/** One of `words`, and not a part of a longer word. */
const oneOf = (words: readonly string[]): RegExp => {
  const each = words.map((word) => word.replace(/[$.]/g, String.raw`\$&`));
  return new RegExp(
    each
      .map((word) => `${/^\p{L}/u.test(word) ? String.raw`(?<!\p{L})` : ''}${word}`)
      .map((word) => (/\p{L}$/u.test(word) ? String.raw`${word}(?!\p{L})` : word))
      .join('|'),
    'gu',
  );
};

function readNames(): Names {
  const means = new Map<string, Set<string>>();
  const [written, said] = [new Set<string>(), new Set<string>()];
  const add = (to: Set<string>, words: string, code: string) => {
    to.add(words);
    means.set(words, (means.get(words) ?? new Set()).add(code));
  };
  for (const code of Intl.supportedValuesOf('currency')) {
    const as = (currencyDisplay: 'name' | 'symbol' | 'narrowSymbol', amount = 1) =>
      new Intl.NumberFormat('en', {
        ...{ style: 'currency', currency: code, currencyDisplay },
        maximumFractionDigits: 0,
      })
        .formatToParts(amount)
        .find(({ type }) => type === 'currency')?.value ?? code;
    add(written, code, code);
    if (IN_SMALL.has(code.toLowerCase())) add(written, code.toLowerCase(), code);
    for (const sign of [as('symbol'), as('narrowSymbol'), ...(ALSO[code] ?? [])]) {
      // A letter alone, as rand's "R" is, says nothing by itself.
      if (sign.length > 1 || /\p{Sc}/u.test(sign)) add(written, sign, code);
    }
    for (const name of [as('name'), as('name', 2)].map((each) => each.toLowerCase())) {
      add(said, name, code);
      const noun = name.split(' ').at(-1) ?? name;
      if (!EVERYDAY.has(noun)) add(said, noun, code);
    }
  }
  return { means, written: oneOf([...written]), said: oneOf([...said]) };
}

let read: Names | undefined;

/**
 * Whether words name a currency, and it isn't this one. What means one currency alone goes before
 * what several share: "$93,000 CAD" is Canada's.
 */
export function namesAnotherCurrency(words: string, currency: string): boolean {
  const { means, written, said } = (read ??= readNames());
  const named = [...(words.match(written) ?? []), ...(words.toLowerCase().match(said) ?? [])].map(
    (each) => means.get(each) ?? new Set<string>(),
  );
  const alone = named.filter(({ size }) => size === 1);
  const telling = alone.length > 0 ? alone : named;
  return telling.length > 0 && !telling.some((each) => each.has(currency));
}
