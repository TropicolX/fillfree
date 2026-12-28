import { z } from 'zod';
import { manyTitles } from '../jobs/fit/titles';
import { FiledEmployers, NumberColumn, TableFile } from './table';
import type { TitledTable } from './table-fit';

/*
 * A table as it's kept in the browser (DESIGN 7, "Every job there is"). A file is unzipped, checked
 * and gone through once, as it comes, in the background. What's kept is what that made of it, in
 * columns, so the Jobs page only has to copy it, however many jobs there are.
 */

/**
 * The form below, and the words that `titleWords` finds. When either changes this gets the next
 * number, and the tables that are here are kept again.
 */
export const FORM = 1;

const Packed = z.union([
  z.instanceof(Uint8Array),
  z.instanceof(Uint16Array),
  z.instanceof(Uint32Array),
]);
type Packed = z.infer<typeof Packed>;

export const KeptTable = z.object({
  /** Its lists, as JSON: read back quicker so than as they are. All its texts are in UTF-8. */
  lists: z.instanceof(Uint8Array),
  /** Its columns of texts, each text with `END` after it. */
  job: z.instanceof(Uint8Array),
  title: z.instanceof(Uint8Array),
  numbers: z.record(NumberColumn, Packed),
  /** The titles' main words (`ManyTitles`). */
  titles: z.object({ words: z.instanceof(Uint8Array), counts: Packed, places: Packed }),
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

const wordsIn = (titles: readonly string[]): KeptTable['titles'] => {
  const { words, counts, places } = manyTitles(titles);
  return { words: inOne(words), counts: packed(counts), places: packed(places) };
};

/** A table's file in the form it's kept in. One that isn't a table's is an error. */
export function keptTable(file: unknown): KeptTable {
  const { places, wheres, times, pays, languages, jobs } = TableFile.parse(file);
  // As the file has them: one on a board this copy doesn't know is nothing to it, and is there for
  // the copy that does.
  const { employers } = file as { employers: unknown };
  return {
    lists: written(JSON.stringify({ employers, places, wheres, times, pays, languages })),
    job: inOne(jobs.job),
    title: inOne(jobs.title),
    numbers: Object.fromEntries(
      NumberColumn.options.map((name) => [name, packed(jobs[name])]),
    ) as KeptTable['numbers'],
    titles: wordsIn(jobs.title),
  };
}

/** Reads a kept table. One that isn't whole is an error. */
export function readKept({ lists, job, title, numbers, titles }: KeptTable): TitledTable {
  const [names, theirs] = [textsIn(job), textsIn(title)];
  const { length } = names;
  if (![theirs, titles.counts, ...Object.values(numbers)].every((its) => its.length === length)) {
    throw new Error('a column of a kept table is short');
  }
  const its = JSON.parse(read(lists)) as Omit<TableFile, 'version' | 'jobs'>;
  return {
    table: {
      ...{ ...its, employers: FiledEmployers.parse(its.employers) },
      jobs: { ...numbers, job: names, title: theirs },
    },
    titles: { ...titles, words: textsIn(titles.words) },
  };
}

/** A kept table with its titles' words as they're found now. One that isn't whole is an error. */
export const keptAgain = (kept: KeptTable): KeptTable => ({
  ...kept,
  titles: wordsIn(readKept(kept).table.jobs.title),
});
