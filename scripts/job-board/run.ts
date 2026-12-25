// Reads the employers' boards into the software jobs they hold (`collect.ts`).
//
// Run: pnpm jobs:collect <folder>
// The folder holds `employers.json` (`known.ts`), which `pnpm jobs:find` makes. What their boards
// hold is written to `held.json` beside it, by `keyOf`, and read back the next time, for the boards
// that can't be read then. Employers whose boards are gone are taken out of `employers.json`.
// It asks for three hours at most, those with jobs first (`due.ts`): the rest wait for the next run.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardAsker } from './ask';
import { collect, keyOf, type Held } from './collect';
import { dueNow } from './due';
import { readKnown, stillKnown, withNames, writeKnown, writeWhole } from './known';

/** How long a run goes on asking: what it has read is written only once it's done. */
const LONGEST = 3 * 60 * 60 * 1000;

/** Reads the boards of a folder's employers, writes what they hold, and says how it went. */
export async function run(folder: string, ask = boardAsker(), now = Date.now()): Promise<string> {
  const to = join(folder, 'held.json');
  const employers = readKnown(folder);
  // Going on with none would empty what's held.
  if (employers === undefined) throw new Error('No employers.json there: pnpm jobs:find makes it');
  // Written by this script alone. One that can't be read stops the run: going on would lose it.
  const last = existsSync(to) ? (JSON.parse(readFileSync(to, 'utf8')) as Record<string, Held>) : {};
  // One that's no longer among them wouldn't be read again, and its jobs would never close.
  const listed = new Set(employers.map(keyOf));
  const before = new Map(Object.entries(last).filter(([key]) => listed.has(key)));
  const due = dueNow(employers, before, now);
  const collected = await collect(due, before, ask, now);
  const { gone, failed } = collected;
  const asked = new Set(due.map(keyOf));
  const left = [...before].filter(([key]) => !asked.has(key));
  const held = new Map([...left, ...collected.held]);
  writeWhole(to, Object.fromEntries(held));
  const known = await withNames(stillKnown(employers, collected, before, now), collected, ask);
  writeKnown(folder, known);

  const jobs = [...held.values()].flatMap((board) => board.jobs);
  const kept = [...failed.keys()].filter((key) => held.has(key)).length;
  const reasons = Map.groupBy(failed.keys(), (key) => failed.get(key) ?? '');
  return [
    `${String(employers.length)} employers, ${String(left.length)} left for later: ` +
      `${String(collected.held.size)} with a board, ` +
      `${String(gone.length)} gone (${String(employers.length - known.length)} taken out), ` +
      `${String(failed.size)} that couldn’t be read (${String(kept)} kept from before)`,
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
  console.log(await run(folder, boardAsker(fetch, undefined, Date.now() + LONGEST)));
}
