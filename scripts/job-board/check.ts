// Reads the files `pnpm jobs:files` wrote as the extension will, before they're put up.
//
// Run: pnpm jobs:check <folder>
// A shelf whose tables can't be read, or that has another number of jobs than the index says, is an
// error: whoever chose a country on it would have no jobs from there until the next files. So is a
// place's count of the jobs on them, or a pack of words that can't be read.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { placesOf } from '../../src/job-board/places';
import {
  GoneFile,
  packFile,
  type Shelf,
  SHELF_FILES,
  SHELF_INDEX,
  ShelfIndex,
  tableFile,
} from '../../src/job-board/shelf-index';
import { type FiledJob, readTable, TableFile } from '../../src/job-board/table';
import { joined } from '../../src/job-board/table-join';
import { addEarned } from '../../src/job-board/word-index';

const bytesOf = (folder: string, name: string) =>
  readFileSync(join(folder, 'files', SHELF_FILES, name));
const open = (folder: string, name: string): unknown =>
  JSON.parse(gunzipSync(bytesOf(folder, name)).toString());

/** The index of a folder's shelves. */
export const indexIn = (folder: string): ShelfIndex =>
  ShelfIndex.parse(JSON.parse(bytesOf(folder, SHELF_INDEX).toString()));

/** A shelf's jobs, from its tables without the ones gone since. */
export function jobsOn(folder: string, { parts, gone }: Shelf): FiledJob[] {
  const without = gone === undefined ? [] : GoneFile.parse(open(folder, gone));
  const written = parts.map(({ name }, at) => ({
    table: TableFile.parse(open(folder, tableFile(name))),
    gone: without[at] ?? [],
  }));
  const { length, jobAt } = readTable(joined(written).table);
  return Array.from({ length }, (_, at) => jobAt(at) ?? []).flat();
}

/** Reads every shelf's tables and packs of words, and says what there is. */
export function checkShelves(folder: string): string {
  const index = indexIn(folder);
  let packs = 0;
  let jobs = 0;
  const places = new Map<string, number>();
  for (const [name, shelf] of Object.entries(index.shelves)) {
    const read = jobsOn(folder, shelf);
    if (read.length !== shelf.jobs) {
      const but = `where the index says ${String(shelf.jobs)}`;
      throw new Error(`${name} has ${String(read.length)} jobs, ${but}`);
    }
    jobs += read.length;
    for (const place of read.flatMap(placesOf)) places.set(place, (places.get(place) ?? 0) + 1);
    for (const part of shelf.parts) {
      for (let pack = 0; pack < part.packs; pack += 1) {
        const file = packFile(part.name, pack);
        if (!addEarned(bytesOf(folder, file), new Set(), new Uint32Array())) {
          throw new Error(`${file} can’t be read`);
        }
        packs += 1;
      }
    }
  }
  if (jobs !== index.jobs) throw new Error(`The shelves don’t have all ${String(index.jobs)} jobs`);
  for (const place of new Set([...places.keys(), ...Object.keys(index.places)])) {
    const [there, said] = [places.get(place) ?? 0, index.places[place] ?? 0];
    if (there !== said) {
      const but = `where the index says ${String(said)}`;
      throw new Error(`${String(there)} jobs are in ${place}, ${but}`);
    }
  }
  const count = Object.keys(index.shelves).length;
  return `${String(jobs)} jobs on ${String(count)} shelves, and ${String(packs)} packs of words, each read`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds files/, as pnpm jobs:files writes it.');
    process.exit(2);
  }
  console.log(checkShelves(folder));
}
