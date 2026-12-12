import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readZipEntry } from '../resume/zip';
import { zipOf } from './zip-writer';

const encode = (text: string) => new TextEncoder().encode(text);

const FILES = [
  { name: '[Content_Types].xml', bytes: encode('<?xml version="1.0"?><Types/>') },
  {
    name: 'word/document.xml',
    bytes: encode(`<w:body>${'<w:t>Linnea</w:t>'.repeat(400)}</w:body>`),
  },
  { name: 'word/empty.xml', bytes: new Uint8Array() },
  { name: 'word/résumé.xml', bytes: encode('Ystad, Sverige') },
];

/** Each file's header and its entry in the table of contents, as a zip reader takes them. */
function entriesOf(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  return Array.from({ length: count }, () => {
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const entry = {
      name: new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength)),
      // Flags, method, CRC-32, packed size and size, in the table of contents and the header.
      central: [8, 10, 16, 20, 24].map((field) =>
        field >= 16 ? view.getUint32(at + field, true) : view.getUint16(at + field, true),
      ),
      local: [6, 8, 14, 18, 22].map((field) =>
        field >= 14 ? view.getUint32(local + field, true) : view.getUint16(local + field, true),
      ),
    };
    at += 46 + nameLength;
    return entry;
  });
}

describe('a zip written', () => {
  it('holds each file as it was given, for the zip reader to read back', async () => {
    const zip = await zipOf(FILES);
    for (const { name, bytes } of FILES) {
      expect(await readZipEntry(zip, name)).toEqual(bytes);
    }
    expect(await readZipEntry(zip, 'word/styles.xml')).toBeUndefined();
  });

  it('deflates each file, its CRC-32 and sizes the same in its header and the contents', async () => {
    const zip = await zipOf(FILES);
    const entries = entriesOf(zip);
    expect(entries.map(({ name }) => name)).toEqual(FILES.map(({ name }) => name));
    entries.forEach(({ central, local }, at) => {
      const bytes = FILES[at]?.bytes ?? new Uint8Array();
      const [flags, method, crc, packed, size] = central;
      // UTF-8 names, deflated.
      expect([flags, method, crc, size]).toEqual([0x0800, 8, crc32(bytes), bytes.length]);
      expect(local).toEqual(central);
      if (bytes.length > 1000) expect(packed).toBeLessThan(bytes.length / 10);
    });
  });
});
