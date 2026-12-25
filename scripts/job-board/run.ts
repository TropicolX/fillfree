// Reads the employers' boards into the software jobs they hold (`collect.ts`).
//
// Run: pnpm jobs:collect <folder>
// The folder holds `employers.json`, a list of `{ board, name, company }` (`Employer`), with `eu`
// for one on Lever's EU instance. What their boards hold is written to `held.json` beside it, by
// `keyOf`, and read back the next time, for the boards that can't be read then.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Employer } from '../../src/feed/employer-board';
import { boardAsker } from './ask';
import { collect, type Held } from './collect';

/** Reads the boards of a folder's employers, writes what they hold, and says how it went. */
export async function run(folder: string, ask = boardAsker(), now = Date.now()): Promise<string> {
  const [from, to] = [join(folder, 'employers.json'), join(folder, 'held.json')];
  const employers = z.array(Employer).parse(JSON.parse(readFileSync(from, 'utf8')));
  // Written by this script alone. One that can't be read stops the run: going on would lose it.
  const before = existsSync(to)
    ? (JSON.parse(readFileSync(to, 'utf8')) as Record<string, Held>)
    : {};
  const { held, gone, failed } = await collect(
    employers,
    new Map(Object.entries(before)),
    ask,
    now,
  );
  // Whole or not at all, wherever a run is cut short.
  writeFileSync(`${to}.new`, JSON.stringify(Object.fromEntries(held)));
  renameSync(`${to}.new`, to);

  const jobs = [...held.values()].flatMap((board) => board.jobs);
  const kept = [...failed.keys()].filter((key) => held.has(key)).length;
  const reasons = Map.groupBy(failed.keys(), (key) => failed.get(key) ?? '');
  return [
    `${String(employers.length)} employers: ${String(held.size)} with a board, ` +
      `${String(gone.length)} gone, ${String(failed.size)} that couldn’t be read ` +
      `(${String(kept)} kept from before)`,
    `${String(jobs.length)} software jobs`,
    ...[...reasons].map(
      ([why, keys]) => `  ${why}: ${String(keys.length)}, such as ${keys.slice(0, 3).join(', ')}`,
    ),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds employers.json, and gets held.json.');
    process.exit(2);
  }
  console.log(await run(folder));
}
