// Packs the logos that were found (`logos.ts`) into the files the extension asks for
// (`src/job-board/logo-packs.ts`), and checks them.
//
// Run: pnpm jobs:logo-packs <folder> [--fewer]
// It writes `logos/files/`, which is what's to be hosted (`worker/logos/`). Where it has more than a
// fifth fewer logos than the last time it writes nothing, unless `--fewer` says that's right.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import {
  employerKey,
  LOGO_PACKS,
  logoPackFile,
  logoPackOf,
  type LogosOfName,
} from '../../src/job-board/logo-packs';
import { companyAsked } from '../../src/jobs/company-asked';
import { hiringIn, type Hiring } from './hiring';
import { writeWhole } from './kept-files';
import { StockPictures, type WithLogo } from './logo-stock';
import { readLogos } from './logos';

/**
 * How they're hosted, as Cloudflare reads it. Any page can ask for them, so the extension needs no
 * permission to. A pack keeps its name when what's in it changes, so a browser asks again in a week.
 */
const HEADERS = `/*
  Access-Control-Allow-Origin: *
/*.gz
  Cache-Control: public, max-age=604800
`;
const ROBOTS = `User-agent: *
Disallow: /
`;

/** The least of the logos there were that must still be there. */
const STILL_THERE = 0.8;

/** The logos of the companies that go by one name. */
function ofName(its: readonly WithLogo[]): LogosOfName {
  const images = [...new Set(its.map(({ logo }) => logo.image))];
  const of = its.map(({ employer: { board, name }, logo }) => [
    employerKey(board, name),
    images.indexOf(logo.image),
  ]);
  return { images, of: Object.fromEntries(of) as LogosOfName['of'] };
}

/** What the extension knows an employer by, where it looks for its logo. */
const toldBy = ({ employer: { board, name, company } }: Pick<Hiring, 'employer'>) =>
  `${employerKey(board, name)} ${companyAsked(company)}`;

/** The ones it can't tell apart: a few of one name on a host they share, which may be anyone's. */
function namesakes(hiring: readonly Hiring[]): ReadonlySet<string> {
  const all = [...Map.groupBy(hiring, toldBy)];
  return new Set(
    all.flatMap(([told, its]) => (new Set(its.map(({ goesBy }) => goesBy)).size > 1 ? [told] : [])),
  );
}

/** What's said of the packs beside them, for the next time and to see that they're up. */
interface Packed {
  at: number;
  logos: number;
}
const to = (folder: string) => join(folder, 'logos', 'files');
const saidAt = (folder: string) => join(to(folder), 'index.json');
function before(folder: string): Packed | undefined {
  const at = saidAt(folder);
  return existsSync(at) ? (JSON.parse(readFileSync(at, 'utf8')) as Packed) : undefined;
}

/** What's in each of a folder's packs, and the employers it's of. */
export function logoPacks(folder: string, { fewer = false } = {}) {
  const found = readLogos(folder);
  const hiring = hiringIn(folder);
  const alike = namesakes(hiring);
  const shown = new StockPictures(folder)
    .shownIn(hiring, (key) => found.get(key)?.logo)
    .filter((one) => !alike.has(toldBy(one)));
  const packs = Array.from({ length: LOGO_PACKS }, (): Record<string, LogosOfName> => ({}));
  let logos = 0;
  const byName = Map.groupBy(shown, ({ employer }) => companyAsked(employer.company));
  // In one order, so the same logos make the same packs.
  for (const [asked, its] of [...byName].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
    const entry = ofName(its);
    logos += entry.images.length;
    const pack = packs[logoPackOf(asked)];
    if (pack !== undefined) pack[asked] = entry;
  }
  const had = before(folder)?.logos ?? 0;
  if (!fewer && logos < had * STILL_THERE) {
    throw new Error(`There are ${String(logos)} logos where there were ${String(had)}`);
  }
  return { packs, logos, shown, hiring };
}

/** Writes a folder's packs, and says how it went. */
export function writeLogoPacks(
  folder: string,
  now = Date.now(),
  how?: Parameters<typeof logoPacks>[1],
): string {
  const { packs, logos, shown, hiring } = logoPacks(folder, how);
  let bytes = 0;
  for (const [at, pack] of packs.entries()) {
    const file = join(to(folder), logoPackFile(at));
    mkdirSync(dirname(file), { recursive: true });
    const zipped = gzipSync(JSON.stringify(pack), { level: 9 });
    bytes += zipped.length;
    writeFileSync(file, zipped);
  }
  writeFileSync(join(to(folder), '_headers'), HEADERS);
  writeFileSync(join(to(folder), 'robots.txt'), ROBOTS);
  writeWhole(saidAt(folder), { at: now, logos } satisfies Packed);

  const count = (some: readonly { jobs: number }[]) =>
    some.reduce((sum, { jobs }) => sum + jobs, 0);
  const share = Math.round((100 * count(shown)) / count(hiring));
  const size = (bytes / LOGO_PACKS / 1000).toFixed(1);
  return (
    `${String(logos)} logos for ${String(shown.length)} of ${String(hiring.length)} employers, with ` +
    `${String(share)}% of the jobs, in ${String(LOGO_PACKS)} packs of ${size} kB on average`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { fewer: { type: 'boolean' } },
  });
  const [folder] = positionals;
  if (folder === undefined) {
    console.error('Which folder? It holds files/ and logos/found/, and gets logos/files/.');
    process.exit(2);
  }
  console.log(writeLogoPacks(folder, Date.now(), values));
}
