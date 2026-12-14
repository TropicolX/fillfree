import type { BankEntry, Fact } from './entry';

/** A confirmed fact, and the entry that says it. */
export interface FactAt {
  entryId: string;
  fact: Fact;
}

/**
 * Two confirmed facts that can't both be right: "led 4 people" and "led 6 people", about the same
 * project at the same time. fillfree asks which is right and never picks (SPEC 4.14).
 */
export interface Disagreement {
  first: FactAt;
  second: FactAt;
}

/** Words that only soften a number: "about 12%" and "12%" say the same thing. */
const SOFTENERS = /\b(?:about|around|roughly|nearly|almost|approximately)\b\s*|~\s*/gi;
const NUMBER = /\d+(?:[.,]\d+)*/g;

/** A fact's wording with its numbers taken out, to compare: "led # people". */
const wordingOf = (text: string) =>
  text.toLowerCase().replace(SOFTENERS, '').replace(NUMBER, '#').replace(/\s+/g, ' ').trim();

/** The numbers in a fact, as written but for thousands separators: "1,200" is "1200". */
const numbersOf = (text: string) =>
  (text.match(NUMBER) ?? []).map((number) => number.replace(/,(?=\d{3}\b)/g, '')).join(' ');

/** Whether two facts say the same thing with different numbers: "led 4 people", "led about 6 people". */
export function sayDifferently(one: string, other: string): boolean {
  const wording = wordingOf(one);
  return (
    wording.includes('#') && wording === wordingOf(other) && numbersOf(one) !== numbersOf(other)
  );
}

/** Whether two entries' times could be the same: they overlap, or one of them isn't known. */
function sameTime(a: BankEntry, b: BankEntry): boolean {
  if (a.when === null || b.when === null) return true;
  const start = (when: NonNullable<BankEntry['when']>) => when.start ?? '0000';
  const end = (when: NonNullable<BankEntry['when']>) => when.end ?? '9999';
  // Partial dates ("2021", "2021-04") compare by their text; a year covers all of its months.
  return start(a.when) <= `${end(b.when)}-99` && start(b.when) <= `${end(a.when)}-99`;
}

/**
 * Pairs of confirmed facts in different entries that disagree: the same place, a time that could
 * be the same, the same wording and different numbers. Facts with no number, and entries with no
 * place, have nothing to compare.
 */
export function disagreementsIn(entries: readonly BankEntry[]): Disagreement[] {
  const found: Disagreement[] = [];
  const seen = new Map<string, { entry: BankEntry; fact: Fact }[]>();
  for (const entry of entries) {
    if (entry.where === null) continue;
    const place = `${entry.where.kind}:${entry.where.name.trim().toLowerCase()}`;
    for (const fact of entry.facts) {
      const wording = wordingOf(fact.text);
      if (!fact.confirmed || !wording.includes('#')) continue;
      const key = `${place}|${wording}`;
      const earlier = seen.get(key) ?? [];
      for (const other of earlier) {
        if (
          other.entry.id !== entry.id &&
          sayDifferently(other.fact.text, fact.text) &&
          sameTime(other.entry, entry)
        ) {
          found.push({
            first: { entryId: other.entry.id, fact: other.fact },
            second: { entryId: entry.id, fact },
          });
        }
      }
      seen.set(key, [...earlier, { entry, fact }]);
    }
  }
  return found;
}

/** A fact's key in the whole bank: its entry's id with its own, as a fact's is only its entry's. */
const factKey = ({ entryId, fact }: FactAt) => `${entryId} ${fact.id}`;

/**
 * The bank as fillfree writes from it: without either fact of a disagreement until the person says
 * which is right, as it never picks one (SPEC 4.14). An entry left with no facts is left out too,
 * as its words would say what its facts did.
 */
export function settledOf(entries: readonly BankEntry[]): readonly BankEntry[] {
  const open = new Set(
    disagreementsIn(entries).flatMap(({ first, second }) => [factKey(first), factKey(second)]),
  );
  if (open.size === 0) return entries;
  return entries.flatMap((entry) => {
    const facts = entry.facts.filter((fact) => !open.has(factKey({ entryId: entry.id, fact })));
    if (facts.length === entry.facts.length) return [entry];
    return facts.length === 0 ? [] : [{ ...entry, facts }];
  });
}
