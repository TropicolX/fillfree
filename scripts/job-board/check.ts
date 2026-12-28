// Reads the files `pnpm jobs:files` wrote as the extension will, before they're put up.
//
// Run: pnpm jobs:check <folder>
// A place whose file or its changes can't be read, or that has another number of jobs than the index
// says, is an error: whoever chose that place would have no jobs from it until the next files. So is a
// shelf's, a place's count of the jobs on them, or a pack of words that can't be read.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Changes, withChanges } from '../../src/job-board/changes';
import { BoardFile, jobsIn, LAYOUT } from '../../src/job-board/file';
import { BoardIndex, EVERYWHERE, placesOf } from '../../src/job-board/places';
import {
  GoneFile,
  packFile,
  SHELF_FILES,
  SHELF_INDEX,
  ShelfIndex,
  tableFile,
} from '../../src/job-board/shelf-index';
import { openTable, TableFile } from '../../src/job-board/table';
import { joined } from '../../src/job-board/table-join';
import { addEarned } from '../../src/job-board/word-index';

/** Reads every place's file in a folder, and says what there is. */
export function checkFiles(folder: string): string {
  const from = join(folder, 'files', String(LAYOUT));
  const open = (name: string): unknown =>
    JSON.parse(gunzipSync(readFileSync(join(from, name))).toString());
  const index = BoardIndex.parse(JSON.parse(readFileSync(join(from, 'index.json'), 'utf8')));
  for (const [place, { file, changes, jobs }] of Object.entries(index.places)) {
    const written = BoardFile.parse(open(file));
    const now =
      changes === undefined ? written : withChanges(written, Changes.parse(open(changes)));
    const read = jobsIn(now).length;
    if (read !== jobs) {
      const said = `${String(read)} jobs, where the index says ${String(jobs)}`;
      throw new Error(`${place} has ${said}`);
    }
  }
  if (index.places[EVERYWHERE]?.jobs !== index.jobs) {
    throw new Error(`Everywhere doesn’t have all ${String(index.jobs)} jobs`);
  }
  const count = Object.keys(index.places).length - 1;
  return `${String(index.jobs)} jobs in ${String(count)} places, each read as the extension will`;
}

/** Reads every shelf's tables and packs of words, and says what there is. */
export function checkShelves(folder: string): string {
  const from = join(folder, 'files', SHELF_FILES);
  const open = (name: string): unknown =>
    JSON.parse(gunzipSync(readFileSync(join(from, name))).toString());
  const index = ShelfIndex.parse(JSON.parse(readFileSync(join(from, SHELF_INDEX), 'utf8')));
  let packs = 0;
  let jobs = 0;
  const places = new Map<string, number>();
  for (const [shelf, { parts, gone, jobs: said }] of Object.entries(index.shelves)) {
    const without = gone === undefined ? [] : GoneFile.parse(open(gone));
    const written = parts.map(({ name }, at) => ({
      table: TableFile.parse(open(tableFile(name))),
      gone: without[at] ?? [],
    }));
    const { length: read, jobAt } = openTable(joined(written).table);
    for (let at = 0; at < read; at += 1) {
      for (const place of placesOf(jobAt(at) ?? { countries: [], regions: [] })) {
        places.set(place, (places.get(place) ?? 0) + 1);
      }
    }
    if (read !== said) {
      throw new Error(`${shelf} has ${String(read)} jobs, where the index says ${String(said)}`);
    }
    jobs += read;
    for (const part of parts) {
      for (let pack = 0; pack < part.packs; pack += 1) {
        const bytes = readFileSync(join(from, packFile(part.name, pack)));
        if (!addEarned(bytes, new Set(), new Uint32Array())) {
          throw new Error(`${packFile(part.name, pack)} can’t be read`);
        }
        packs += 1;
      }
    }
  }
  if (jobs !== index.jobs) throw new Error(`The shelves don’t have all ${String(index.jobs)} jobs`);
  const { places: counted = {} } = index;
  for (const place of new Set([...places.keys(), ...Object.keys(counted)])) {
    const [there, said] = [places.get(place) ?? 0, counted[place] ?? 0];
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
  console.log(checkFiles(folder));
  console.log(checkShelves(folder));
}
