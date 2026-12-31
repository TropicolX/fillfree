/**
 * The codes of the money in use, and of a few that have just gone and are still written. A browser's
 * own list can have what's long gone too: Firefox's has the old peseta, and the “US Dollar (Next day)”.
 */
export const CURRENCY_CODES = [
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP',
  'BYN BZD CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP',
  'GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES',
  'KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR',
  'MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB',
  'RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY',
  'TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG ZWL',
].flatMap((codes) => codes.split(' '));

const NAMES = new Intl.DisplayNames(['en'], { type: 'currency' });
/** The names of money that's too new for some browsers, as Chrome has none for these. */
const NEW: Readonly<Record<string, string>> = {
  SLE: 'Sierra Leonean Leone',
  XCG: 'Caribbean guilder',
  ZWG: 'Zimbabwean Gold',
};

/** A currency's name in English: “Norwegian Krone”. */
export function currencyName(code: string): string {
  const name = NAMES.of(code) ?? code;
  return name === code ? (NEW[code] ?? code) : name;
}
