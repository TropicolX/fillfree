/*
 * Just enough of the zip format to read one file out of a Word document (a .docx is a zip of XML),
 * or a CSV out of a spreadsheet's export, with the browser's own inflate, so neither needs a
 * library. Zip64 and encryption, which Word and these exports don't use, are refused.
 */

const LOCAL_FILE = 0x04034b50;
const CENTRAL_FILE = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

export class ZipError extends Error {
  override name = 'ZipError';
}

/** A file in a zip, as its table of contents gives it. */
interface Entry {
  name: string;
  flags: number;
  method: number;
  /** Its bytes in the zip, and unpacked. */
  packed: number;
  size: number;
  /** Where its own header starts. */
  local: number;
}

/** Each file in the zip's table of contents, in order. */
function* entriesOf(zip: Uint8Array): Generator<Entry> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== CENTRAL_FILE) {
      throw new ZipError('The file’s table of contents is damaged.');
    }
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    yield {
      name: new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength)),
      flags: view.getUint16(offset + 8, true),
      method: view.getUint16(offset + 10, true),
      packed: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      local: view.getUint32(offset + 42, true),
    };
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

/** The files in the zip, by name, each with how big it is unpacked. */
export function zipEntries(zip: Uint8Array): { name: string; size: number }[] {
  return [...entriesOf(zip)].map(({ name, size }) => ({ name, size }));
}

/** The contents of the file called `name` in the zip, or undefined when it has none. */
export async function readZipEntry(zip: Uint8Array, name: string): Promise<Uint8Array | undefined> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (const { name: entryName, flags, method, packed, local } of entriesOf(zip)) {
    if (entryName !== name) continue;
    if (flags & 1) throw new ZipError('The file is encrypted.');
    if (view.getUint32(local, true) !== LOCAL_FILE) throw new ZipError('A file in it is damaged.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = zip.subarray(start, start + packed);
    if (method === 0) return data;
    if (method === 8) return inflate(data);
    throw new ZipError(
      `A file in it is packed a way fillfree can’t read (method ${String(method)}).`,
    );
  }
  return undefined;
}

/** Where the end-of-central-directory record starts: within the last 64 KB, before any comment. */
function findEnd(view: DataView): number {
  for (let at = view.byteLength - 22; at >= Math.max(0, view.byteLength - 65_557); at--) {
    if (view.getUint32(at, true) === END_OF_CENTRAL) return at;
  }
  throw new ZipError('It isn’t a zip file.');
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
