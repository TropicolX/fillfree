// Writes the files the extension downloads (`src/job-board`) from what a collection holds.
//
// Run: pnpm jobs:files <folder>
// From the folder's `held.json` and `employers.json`, it writes `files/` beside them: what's to be
// hosted, each place's file and the index of them all. A place whose jobs have changed a little
// keeps the file it had, with one of the changes beside it, so it needs the last `files/` too.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { changesSince } from '../../src/job-board/changes';
import { BoardFile, LAYOUT, packed } from '../../src/job-board/file';
import type { BoardJob, EmployerJobs } from '../../src/job-board/job';
import { BoardIndex, placesOf } from '../../src/job-board/places';
import { keyOf } from './collect';
import { readHeld, readKnown, writeWhole } from './known';

/**
 * How they're hosted (`worker/jobs/`), as Cloudflare reads it. Any page can ask for them, so the
 * extension needs no permission to. A place's file is named by what's in it, so whoever has it needn't
 * ask again, while the index is asked about each time.
 */
const HEADERS = `/*
  Access-Control-Allow-Origin: *
/*.gz
  Cache-Control: public, max-age=31536000, immutable
`;

/** Changes past this share of their file's size aren't kept beside it: it's written again. */
const WORTH_REWRITING = 0.15;

/** Each place's jobs, by employer, in the employers' order. */
function byPlace(folder: string): Map<string, EmployerJobs[]> {
  const held = readHeld(folder);
  const places = new Map<string, EmployerJobs[]>();
  for (const employer of readKnown(folder) ?? []) {
    const own = new Map<string, BoardJob[]>();
    for (const job of held.get(keyOf(employer))?.jobs ?? []) {
      for (const place of placesOf(job)) own.set(place, [...(own.get(place) ?? []), job]);
    }
    const named = { ...employer, company: employer.company ?? employer.name };
    for (const [place, jobs] of own) {
      places.set(place, [...(places.get(place) ?? []), { employer: named, jobs }]);
    }
  }
  return places;
}

/** Writes a folder's files, and says how it went. */
export function writeFiles(folder: string, now = Date.now()): string {
  // Under its layout's number, so the next layout's can be beside it for as long as it's read.
  const to = join(folder, 'files', String(LAYOUT));
  mkdirSync(to, { recursive: true });
  const index = join(to, 'index.json');
  const last = existsSync(index)
    ? BoardIndex.parse(JSON.parse(readFileSync(index, 'utf8'))).places
    : {};
  /** Writes a file by what's in it, so one that's the same has the same name, and gives both. */
  const write = (name: string, data: unknown) => {
    const bytes = gzipSync(JSON.stringify(data), { level: 9 });
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const file = `${name}-${hash}.json.gz`;
    if (!existsSync(join(to, file))) writeFileSync(join(to, file), bytes);
    return { file, size: bytes.length };
  };

  const places: BoardIndex['places'] = {};
  let rewritten = 0;
  for (const [place, held] of [...byPlace(folder)].sort(([a], [b]) => a.localeCompare(b))) {
    const jobs = held.reduce((count, { jobs: own }) => count + own.length, 0);
    const kept = last[place]?.file;
    if (kept !== undefined && existsSync(join(to, kept))) {
      const bytes = readFileSync(join(to, kept));
      const changes = changesSince(BoardFile.parse(JSON.parse(gunzipSync(bytes).toString())), held);
      if (changes.gone.length + changes.added.jobs.length === 0) {
        places[place] = { jobs, file: kept };
        continue;
      }
      const written = write(`${place}-changes`, changes);
      if (written.size <= bytes.length * WORTH_REWRITING) {
        places[place] = { jobs, file: kept, changes: written.file };
        continue;
      }
    }
    places[place] = { jobs, file: write(place, packed(held)).file };
    rewritten += 1;
  }
  writeWhole(index, { at: now, places } satisfies BoardIndex);
  writeFileSync(join(folder, 'files', '_headers'), HEADERS);

  // The last index's stay: someone may have fetched it a moment ago, and be about to ask for them.
  const named = new Set(
    [...Object.values(places), ...Object.values(last)].flatMap(({ file, changes }) => [
      file,
      changes,
    ]),
  );
  for (const file of readdirSync(to)) {
    if (file.endsWith('.gz') && !named.has(file)) rmSync(join(to, file));
  }
  return `${String(Object.keys(places).length)} places, ${String(rewritten)} written whole`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds held.json and employers.json, and gets files/.');
    process.exit(2);
  }
  console.log(writeFiles(folder));
}
