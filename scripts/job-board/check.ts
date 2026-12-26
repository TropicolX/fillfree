// Reads the files `pnpm jobs:files` wrote as the extension will, before they're put up.
//
// Run: pnpm jobs:check <folder>
// A place whose file or its changes can't be read, or that has another number of jobs than the index
// says, is an error: whoever chose that place would have no jobs from it until the next files.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Changes, withChanges } from '../../src/job-board/changes';
import { BoardFile, jobsIn, LAYOUT } from '../../src/job-board/file';
import { BoardIndex, EVERYWHERE } from '../../src/job-board/places';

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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds files/, as pnpm jobs:files writes it.');
    process.exit(2);
  }
  console.log(checkFiles(folder));
}
