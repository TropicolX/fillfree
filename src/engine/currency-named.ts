/*
 * The currencies a question names, by their codes, and by the names and the signs the browser has
 * for each: "in EUR", "Canadian dollars", "(₦)", "R$".
 */

/** The money in use. A browser's own list can have what's long gone too, as Firefox's does. */
const CODES = [
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP',
  'BYN BZD CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP',
  'GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES',
  'KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR',
  'MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB',
  'RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY',
  'TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG ZWL',
].flatMap((codes) => codes.split(' '));
/** Signs the browser's list lacks: a country's own way to write what others share. */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  USD: ['US$', 'US $'],
  CAD: ['C$'],
  AUD: ['AU$'],
  SGD: ['S$'],
  INR: ['Rs'],
  TRY: ['TL'],
  CNY: ['RMB'],
  KES: ['KSh'],
};
/** And names it says another way. */
const SAID_TOO: Readonly<Record<string, readonly string[]>> = {
  USD: ['american dollars'],
  NZD: ['nz dollars'],
  BRL: ['reais'],
  KRW: ['korean won'],
};
/** Codes that a line in capitals has as words. Their names still find them. */
const IN_CAPITALS = new Set(['ALL', 'TOP']);
/** The codes told in small letters too, where any would catch "all", "top" and "try". */
const IN_SMALL = new Set(
  'usd eur gbp cad aud nzd sgd hkd chf sek nok dkk pln czk inr ngn kes ghs zar aed brl mxn jpy cny'.split(
    ' ',
  ),
);
/** Last words of money's names that are everyday ones: "a real challenge". */
const EVERYDAY = new Set('gold mark marks real won'.split(' '));

interface Names {
  /** What can be written, and the currencies each can mean: "$" is any dollar. */
  means: ReadonlyMap<string, ReadonlySet<string>>;
  /** Codes and signs, looked for as they're written; names, in small letters. */
  written: RegExp;
  said: RegExp;
}

/** One of `words`, and not a part of a longer word. */
const oneOf = (words: readonly string[]): RegExp => {
  const each = words.map((word) => word.replace(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`));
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
  for (const code of CODES) {
    const as = (currencyDisplay: 'name' | 'symbol' | 'narrowSymbol', amount = 1) =>
      new Intl.NumberFormat('en', {
        ...{ style: 'currency', currency: code, currencyDisplay },
        maximumFractionDigits: 0,
      })
        .formatToParts(amount)
        .find(({ type }) => type === 'currency')?.value ?? code;
    if (!IN_CAPITALS.has(code)) add(written, code, code);
    if (IN_SMALL.has(code.toLowerCase())) add(written, code.toLowerCase(), code);
    for (const sign of [as('symbol'), as('narrowSymbol'), ...(ALSO[code] ?? [])]) {
      // A letter alone, as rand's "R" is, says nothing by itself.
      const isSign = sign !== code && (sign.length > 1 || /\p{Sc}/u.test(sign));
      if (isSign) add(written, sign, code);
    }
    for (const name of SAID_TOO[code] ?? []) add(said, name, code);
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
 * Whether words name a currency, and it isn't this one. What means one alone says which one a sign
 * beside it is, where it can be that: "$93,000 CAD" is Canada's, and "€ or £" is either.
 */
export function namesAnotherCurrency(asked: string, currency: string): boolean {
  const { means, written, said } = (read ??= readNames());
  const words = asked.replaceAll('U.S.', 'US');
  const named = [...(words.match(written) ?? []), ...(words.toLowerCase().match(said) ?? [])].map(
    (each) => means.get(each) ?? new Set<string>(),
  );
  const alone = new Set(named.filter(({ size }) => size === 1).flatMap((each) => [...each]));
  const telling = named.filter(
    (each) => each.size === 1 || ![...each].some((code) => alone.has(code)),
  );
  return telling.length > 0 && !telling.some((each) => each.has(currency));
}
