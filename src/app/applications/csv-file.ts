import { logger } from '../../lib/logger';
import { readZipEntry, zipEntries } from '../../resume/zip';
import { MOST_BYTES, type Unread } from './csv-table';

/*
 * The CSV in a file picked for "Import CSV" (DESIGN.md section 7, "Importing applications from a
 * CSV"): the file itself, or the CSV in a zip, as Notion exports a database.
 */

/** The most a zip inside a zip is read to: Notion's export can hold its pages' files too. */
const MOST_INNER_ZIP = 50 * 1024 * 1024;

/** A zip's first bytes: "PK", then a file's header or, for an empty zip, its end. */
const isZip = (bytes: Uint8Array): boolean =>
  bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5);

/** A CSV a zip holds: its name, how big it is unpacked, and how to read it. */
interface Found {
  name: string;
  size: number;
  read: () => Promise<Uint8Array | undefined>;
}

/** The last part of a path in a zip, its folders aside. */
const fileName = (path: string): string => path.split('/').at(-1) ?? path;

/** The CSVs in a zip, and, where `deep`, those in each zip inside it. */
async function csvsIn(zip: Uint8Array, deep: boolean): Promise<Found[]> {
  const found: Found[] = [];
  for (const { name: path, size } of zipEntries(zip)) {
    const name = fileName(path);
    // Hidden files, the Mac's "._" ones among them, aren't the CSV they exported.
    if (name.startsWith('.')) continue;
    if (/\.csv$/iu.test(name)) {
      found.push({ name, size, read: () => readZipEntry(zip, path) });
    } else if (deep && /\.zip$/iu.test(name) && size <= MOST_INNER_ZIP) {
      found.push(...(await csvsInside(zip, path)));
    }
  }
  return found;
}

/** The CSVs in the zip at `path` in a zip; none where it can't be read, so one beside it still is. */
async function csvsInside(zip: Uint8Array, path: string): Promise<Found[]> {
  try {
    const inner = await readZipEntry(zip, path);
    return inner !== undefined && isZip(inner) ? await csvsIn(inner, false) : [];
  } catch (error) {
    logger.warn('Applications: a zip inside a zip chosen to import wasn’t read', error);
    return [];
  }
}

/** Notion's every-row file ("…_all.csv") first, then the largest. */
const rank = (one: Found, other: Found): number =>
  Number(/_all\.csv$/iu.test(other.name)) - Number(/_all\.csv$/iu.test(one.name)) ||
  other.size - one.size;

/**
 * The CSV a picked file holds: the file itself; or, in a zip, the CSV in it, looking one zip
 * deep, as Notion's export can hold another; of several, the every-row file, then the largest.
 * Why there's none, for a zip without one, or one too big to read.
 */
export async function csvIn(bytes: Uint8Array): Promise<Uint8Array | Unread> {
  if (!isZip(bytes)) return bytes;
  let found: Found[];
  try {
    found = await csvsIn(bytes, true);
  } catch (error) {
    // A damaged zip is no CSV to them: theirs to export again.
    logger.warn('Applications: a zip chosen to import wasn’t read', error);
    return 'not-csv';
  }
  const [chosen] = found.sort(rank);
  if (chosen === undefined) return 'not-csv';
  if (chosen.size > MOST_BYTES) return 'too-big';
  try {
    return (await chosen.read()) ?? 'not-csv';
  } catch (error) {
    logger.warn('Applications: the CSV in a zip chosen to import wasn’t read', error);
    return 'not-csv';
  }
}
