import { z } from 'zod';
import { manyTitles } from '../jobs/fit/titles';
import type { ManyWords } from '../jobs/many-words';
import { once } from '../lib/once';
import { FiledEmployers, NumberColumn, TableFile } from './table';
import type { TitledTable } from './table-fit';
import { saidByTitles } from './table-levels';
import { titleNumbers } from './table-same';
import { wordsIn, wordsOfEach } from './table-words';

/*
 * A table as it's kept in the browser (DESIGN 7, "Every job there is"). A file is unzipped, checked
 * and gone through once, as it comes, in the background. What's kept is what that made of it, in
 * columns, so the Jobs page only has to copy it, however many jobs there are.
 */

/**
 * The form below, the words that `titleWords` and `plainWords` find, and what `saidByTitles` and
 * `titleNumbers` do. When any of them changes this gets the next number, and the tables that are
 * here are kept again.
 */
export const FORM = 6;

const Packed = z.union([
  z.instanceof(Uint8Array),
  z.instanceof(Uint16Array),
  z.instanceof(Uint32Array),
]);
type Packed = z.infer<typeof Packed>;

/** Many texts' words (`ManyWords`). */
const Words = z.object({ words: z.instanceof(Uint8Array), counts: Packed, places: Packed });

export const KeptTable = z.object({
  /** Its lists, as JSON: read back quicker so than as they are. All its texts are in UTF-8. */
  lists: z.instanceof(Uint8Array),
  /** Its columns of texts, each text with `END` after it. */
  job: z.instanceof(Uint8Array),
  title: z.instanceof(Uint8Array),
  numbers: z.record(NumberColumn, Packed),
  /** The titles' main words. */
  titles: Words,
  /** The words its jobs are found by, which one in the forms before 3 hasn't. */
  words: z.object({ titles: Words, companies: Words }).optional(),
  /** What the titles say of the jobs' levels, which one in the forms before 4 hasn't. */
  levels: z.instanceof(Uint8Array).optional(),
  /** The titles' numbers, which tell those that are the same: not in the forms before 5. */
  titleNumbers: z.instanceof(Uint32Array).optional(),
});
export type KeptTable = z.infer<typeof KeptTable>;

/** What no text has in it. */
const END = '\u0000';
const written = (text: string) => new TextEncoder().encode(text);
const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const inOne = (texts: readonly string[]) =>
  written(texts.map((one) => `${one.replaceAll(END, '')}${END}`).join(''));
const textsIn = (bytes: Uint8Array): string[] => read(bytes).split(END).slice(0, -1);

/** Numbers in the fewest bytes that the highest of them takes. */
function packed(numbers: ArrayLike<number>): Packed {
  const all = Uint32Array.from(numbers);
  const most = all.reduce((highest, one) => Math.max(highest, one), 0);
  if (most < 2 ** 8) return new Uint8Array(all);
  return most < 2 ** 16 ? new Uint16Array(all) : all;
}

const keptWords = ({ words, counts, places }: ManyWords): z.infer<typeof Words> => ({
  ...{ words: inOne(words), counts: packed(counts), places: packed(places) },
});
const readWords = (kept: z.infer<typeof Words>): ManyWords => ({
  ...kept,
  words: textsIn(kept.words),
});

/** The names of a file's employers, with those on a board this copy doesn't know. */
const Companies = z.array(
  z.object({ company: z.string().catch('') }).transform(({ company }) => company),
);

/** What's read of a table's titles, and of its employers as its file has them. */
function readOf(
  titles: readonly string[],
  employers: unknown,
): Pick<KeptTable, 'titles' | 'words' | 'levels' | 'titleNumbers'> {
  const words = wordsOfEach(titles, Companies.parse(employers));
  return {
    titles: keptWords(manyTitles(titles)),
    words: { titles: keptWords(words.titles), companies: keptWords(words.companies) },
    levels: saidByTitles(titles),
    titleNumbers: titleNumbers(titles),
  };
}

/** A table's file in the form it's kept in. One that isn't a table's is an error. */
export function keptTable(file: unknown): KeptTable {
  const { places, wheres, times, pays, languages, also, jobs } = TableFile.parse(file);
  // As the file has them: one on a board this copy doesn't know is nothing to it, and is there for
  // the copy that does.
  const { employers } = file as { employers: unknown };
  return {
    lists: written(JSON.stringify({ employers, places, wheres, times, pays, languages, also })),
    job: inOne(jobs.job),
    title: inOne(jobs.title),
    numbers: Object.fromEntries(
      NumberColumn.options.map((name) => [name, packed(jobs[name])]),
    ) as KeptTable['numbers'],
    ...readOf(jobs.title, employers),
  };
}

type Lists = Omit<TableFile, 'version' | 'jobs'>;
const listsIn = ({ lists }: KeptTable) => JSON.parse(read(lists)) as Lists;

/** Reads a kept table. One that isn't whole is an error. */
export function readKept(kept: KeptTable): TitledTable {
  const { job, title, numbers, titles, words, levels, titleNumbers: told } = kept;
  const [names, theirs] = [textsIn(job), textsIn(title)];
  const { length } = names;
  const its = listsIn(kept);
  const each = [
    ...[theirs, titles.counts, words?.titles.counts ?? theirs],
    ...[levels ?? theirs, told ?? theirs],
    ...Object.values(numbers),
  ];
  const companies = words?.companies.counts ?? its.employers;
  const isWhole = each.every((one) => one.length === length);
  if (!isWhole || companies.length !== its.employers.length) {
    throw new Error('a column of a kept table is short');
  }
  const table = {
    ...{ ...its, employers: FiledEmployers.parse(its.employers) },
    jobs: { ...numbers, job: names, title: theirs },
  };
  return {
    table,
    titles: readWords(titles),
    // Asked for by the first search with words, which a look at the jobs can go without.
    words:
      words === undefined
        ? wordsIn(table)
        : once(() => ({ titles: readWords(words.titles), companies: readWords(words.companies) })),
    levels: once(() => levels ?? saidByTitles(theirs)),
    titleNumbers: once(() => told ?? titleNumbers(theirs)),
  };
}

/** A kept table with its texts as they're read now. One that isn't whole is an error. */
export const keptAgain = (kept: KeptTable): KeptTable => ({
  ...kept,
  ...readOf(readKept(kept).table.jobs.title, listsIn(kept).employers),
});
