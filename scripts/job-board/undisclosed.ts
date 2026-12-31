/*
 * A posting that won't say whose the job is has something in the name's place: "Confidential",
 * 社名非公開. It's an agency's for a client of its, or a job board's.
 */

/** What stands for the company in one of those, before or after what says that it's hidden. */
const WHO = String.raw`(?:arbeitgeber|client|company|empl(?:oyer|oyeur)|cliente|empresa|entreprise|firm|hospital|perusahaan|société|vagas)`;

/** Said at the start, whatever comes after it: "Vertraulich, vermittelt von Kelpline". */
const SAYS_SO = [
  'anoniem',
  'dirahasiakan',
  'n[aã]o (?:divulgad|informad)[ao]',
  'name (?:on request|withheld)',
  'not disclosed',
  'sigilos[ao]s?',
  'undisclosed',
  'vertraulich',
  'не указано',
];
/** What a real company's name can start with too: "Confidential Records", "Unknown Tides". */
const CAN_BE_A_NAME = [
  'anonym(?:e|isiert|ous)?',
  'an[oóô]nim[ao]?',
  'confiden[ct]i?[ae]l(?:le)?',
  'confidenciais',
  'konfidentiell',
  'onbekend',
  'unbekannt',
  'unknown',
];
/** The end of the name, or of its first part: "Confidential (Shipping)", "Confidential - Ystad". */
const IS_ALL = String.raw`(?=\s*(?:[^\p{L}\s]|$))`;

/**
 * In Japanese the words can be anywhere: "a hospital in Ystad <not public>". One with 大手 ("a major")
 * or 某 ("a certain") first says what kind of company it is, but where it's a place's: 大手町, 大手前,
 * 大手門, 大手筋 and 大手通り. A major 通信 ("telecoms") company has only the first letter of that last.
 */
const IN_JAPANESE = [
  '非公開',
  '公開していません',
  '限定公開',
  '^(?:匿名|某|大手(?![前町門筋]|通り))',
];

const UNDISCLOSED = new RegExp(
  [
    ...IN_JAPANESE,
    String.raw`^(?:${WHO} )?(?:${SAYS_SO.join('|')})(?!\p{L})`,
    String.raw`^(?:${WHO} )?(?:${CAN_BE_A_NAME.join('|')})(?: (?:\p{L}{1,30} )?${WHO})?${IS_ALL}`,
    String.raw`^private (?:client|company|employer)${IS_ALL}`,
  ].join('|'),
  'iu',
);

/** Whether what's in the place of a company's name says that it's not being told. */
export const isUndisclosed = (company: string): boolean => UNDISCLOSED.test(company.trim());
