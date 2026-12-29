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
import type { BoardEmployer } from '../../src/job-board/job';
import {
  employerKey,
  LOGO_PACKS,
  logoPackFile,
  logoPackOf,
  type LogosOfName,
} from '../../src/job-board/logo-packs';
import { companyAsked } from '../../src/jobs/company-asked';
import { domainOf } from '../../src/research/site';
import { keyOf } from './collect';
import { hiringIn, type Hiring } from './hiring';
import { writeWhole } from './kept-files';
import { isNamedFor } from './logo-whose';
import { type Logo, readLogos } from './logos';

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

/** The most companies on one careers site that can be a group's, with the group's logo for each. */
const FEW = 3;
/** The least of the logos there were that must still be there. */
const STILL_THERE = 0.8;

/** An employer that has jobs, with its logo. */
interface Shown {
  employer: BoardEmployer;
  jobs: number;
  logo: Logo;
}

const hostOf = (address: string) => domainOf(new URL(address).hostname);

/**
 * Whether a picture is what a site builder or a job system gives to all its sites, by the companies
 * that have it: more than half have nothing in common by name, so there are three of them at least,
 * they're not all on one site, and it's not from the website of any of them.
 */
function isStock(its: readonly Shown[]): boolean {
  const names = [...new Set(its.map(({ employer }) => companyAsked(employer.company)))];
  const isOfOne = new Set(its.map(({ employer }) => keyOf(employer))).size === 1;
  if (isOfOne) return false;
  const first = Map.groupBy(names, (name) => name.split(' ')[0]);
  if (Math.max(...[...first.values()].map((some) => some.length)) * 2 >= names.length) return false;
  const from = new Set(its.map(({ logo }) => hostOf(logo.from)?.domain));
  const name = hostOf(its[0]?.logo.from ?? '')?.name ?? '';
  return from.size > 1 || !its.some(({ employer }) => isNamedFor(name, employer.company));
}

/**
 * Whose the logo is of an employer's companies: the only one there, as on every board, or of those on
 * one careers site, any it's named for, and with one of them the few others of what's then a group.
 * The rest are on a site that lists other companies' jobs.
 */
function onTheirOwn(its: readonly Hiring[]): readonly Hiring[] {
  const { name = '' } = domainOf(its[0]?.employer.name ?? '') ?? {};
  const namedFor = its.filter(({ employer }) => isNamedFor(name, employer.company));
  const isTheirs = its.length === 1 || (its.length <= FEW && namedFor.length > 0);
  return isTheirs ? its : namedFor;
}

/** Who has jobs and a logo to show. */
function shownIn(hiring: readonly Hiring[], logoOf: (key: string) => Logo | undefined): Shown[] {
  const all = [...Map.groupBy(hiring, ({ employer }) => keyOf(employer))].flatMap(([key, its]) => {
    const logo = logoOf(key);
    if (logo === undefined) return [];
    return onTheirOwn(its).map((one) => ({ ...one, logo }));
  });
  return [...Map.groupBy(all, ({ logo }) => logo.image).values()]
    .filter((its) => !isStock(its))
    .flat();
}

/** The logos of the companies that go by one name. */
function ofName(its: readonly Shown[]): LogosOfName {
  const images = [...new Set(its.map(({ logo }) => logo.image))];
  const of = its.map(({ employer: { board, name }, logo }) => [
    employerKey(board, name),
    images.indexOf(logo.image),
  ]);
  return { images, of: Object.fromEntries(of) as LogosOfName['of'] };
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

/** Writes a folder's packs, and says how it went. */
export function writeLogoPacks(folder: string, now = Date.now(), { fewer = false } = {}): string {
  const found = readLogos(folder);
  const hiring = hiringIn(folder);
  const shown = shownIn(hiring, (key) => found.get(key)?.logo);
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
