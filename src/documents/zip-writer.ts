/*
 * Just enough of the zip format to write a Word document (a .docx is a zip of XML), each file
 * deflated with the browser's own compression, so writing one needs no library, as reading one
 * doesn't (`resume/zip.ts`). No Zip64: a document's files are far under its 4 GB.
 */

const LOCAL_FILE = 0x04034b50;
const CENTRAL_FILE = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;
/** Zip 2.0, the version deflate needs. */
const VERSION = 20;
/** Flag bit 11: the file's name is UTF-8. */
const UTF8_NAME = 0x0800;
const DEFLATED = 8;
/** 1 January 1980 at midnight, zip's first date, so a file's date says nothing of when it's made. */
const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;

/** A file to put in a zip: its name, with any folders before it, and its bytes. */
export interface ZipFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** A file's name and what's written of it. */
interface Packed {
  readonly name: Uint8Array;
  readonly data: Uint8Array;
  readonly crc: number;
  readonly size: number;
}

/** `files` as a zip, in the order given, each deflated. */
export async function zipOf(files: readonly ZipFile[]): Promise<Uint8Array> {
  const packed = await Promise.all(
    files.map(async ({ name, bytes }): Promise<Packed> => ({
      name: new TextEncoder().encode(name),
      data: await deflate(bytes),
      crc: crc32(bytes),
      size: bytes.length,
    })),
  );
  const parts: Uint8Array[] = [];
  const contents: Uint8Array[] = [];
  let offset = 0;
  for (const file of packed) {
    const local = new Uint8Array(30 + file.name.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, LOCAL_FILE, true);
    describe(header, 4, file);
    local.set(file.name, 30);
    const central = new Uint8Array(46 + file.name.length);
    const entry = new DataView(central.buffer);
    entry.setUint32(0, CENTRAL_FILE, true);
    entry.setUint16(4, VERSION, true);
    describe(entry, 6, file);
    // No comment, the first disk, no attributes; then where the file's header is.
    entry.setUint32(42, offset, true);
    central.set(file.name, 46);
    parts.push(local, file.data);
    contents.push(central);
    offset += local.length + file.data.length;
  }
  const size = contents.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const record = new DataView(end.buffer);
  record.setUint32(0, END_OF_CENTRAL, true);
  record.setUint16(8, packed.length, true);
  record.setUint16(10, packed.length, true);
  record.setUint32(12, size, true);
  record.setUint32(16, offset, true);
  return joined([...parts, ...contents, end]);
}

/**
 * What a file's header and its entry in the table of contents both say of it, from `at`: the
 * version needed, flags, method, date, CRC-32, sizes and its name's length, with no extra field.
 */
function describe(view: DataView, at: number, { name, data, crc, size }: Packed) {
  view.setUint16(at, VERSION, true);
  view.setUint16(at + 2, UTF8_NAME, true);
  view.setUint16(at + 4, DEFLATED, true);
  view.setUint16(at + 6, DOS_TIME, true);
  view.setUint16(at + 8, DOS_DATE, true);
  view.setUint32(at + 10, crc, true);
  view.setUint32(at + 14, data.length, true);
  view.setUint32(at + 18, size, true);
  view.setUint16(at + 22, name.length, true);
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(bytes)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The CRC-32 of each byte value, as zip computes it (the reflected 0xEDB88320 polynomial). */
const CRC_TABLE = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
