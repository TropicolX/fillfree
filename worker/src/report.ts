import { mostFor } from './names';

/*
 * A report as an install sends it (SPEC 2.9): fillfree's version, the browser, the OS family, and
 * the counts since its last report. Nothing else is taken, and nothing in it names a person.
 */

export const BROWSERS = ['chrome', 'edge', 'firefox'] as const;
/** The OS families, as the browser's `runtime.getPlatformInfo()` names them. */
export const SYSTEMS = ['mac', 'win', 'linux', 'cros', 'android', 'openbsd', 'fuchsia'] as const;

export interface Report {
  readonly version: string;
  readonly browser: (typeof BROWSERS)[number];
  readonly os: (typeof SYSTEMS)[number];
  /** Each name taken, with what it adds: none is 0, and none is past its cap. */
  readonly counts: ReadonlyMap<string, number>;
}

/** The report, with how many of its names weren't taken; or why it's refused. */
export type Read =
  { readonly report: Report; readonly dropped: number } | { readonly refused: string };

const FIELDS = ['browser', 'counts', 'os', 'version'];
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/u;
/** Far more names than an install counts in a week, though fewer than the extension has. */
export const MOST_NAMES = 500;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T);

/**
 * Reads a report from its parsed JSON. Its shape is fixed, so a field missing, extra or of the
 * wrong kind refuses it, as does a count that isn't a whole number or is past its name's cap: a
 * refused report adds nothing. A name not taken here is dropped and the rest are kept, so an
 * install that counts a name this Worker doesn't know yet still has its other counts added.
 */
export function readReport(value: unknown): Read {
  if (!isRecord(value)) return { refused: 'A report is a JSON object.' };
  const fields = Object.keys(value).sort();
  if (fields.join() !== FIELDS.join()) {
    return { refused: `A report has exactly these fields: ${FIELDS.join(', ')}.` };
  }
  const { version, browser, os, counts } = value;
  if (typeof version !== 'string' || !VERSION.test(version)) {
    return { refused: 'Its version is three numbers, as 1.2.3.' };
  }
  if (!oneOf(BROWSERS, browser)) {
    return { refused: `Its browser is one of ${BROWSERS.join(', ')}.` };
  }
  if (!oneOf(SYSTEMS, os)) return { refused: `Its os is one of ${SYSTEMS.join(', ')}.` };
  if (!isRecord(counts)) return { refused: 'Its counts are an object of names and numbers.' };
  const entries = Object.entries(counts);
  if (entries.length > MOST_NAMES) return { refused: `It counts at most ${MOST_NAMES} names.` };

  const taken = new Map<string, number>();
  let dropped = 0;
  for (const [name, n] of entries) {
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) {
      return { refused: 'Each count is a whole number, 0 or more.' };
    }
    const most = mostFor(name);
    if (most === undefined) {
      dropped += 1;
      continue;
    }
    if (n > most) return { refused: `A report adds at most ${most} to “${name}”.` };
    if (n > 0) taken.set(name, n);
  }
  return { report: { version, browser, os, counts: taken }, dropped };
}
