import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readZipEntry, ZipError, zipEntries } from './zip';

/** Writes a small zip, as Word does (packed with deflate, or stored), for tests. */
function zipOf(
  entries: readonly { name: string; data: string; pack: boolean; encrypted?: boolean }[],
): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, pack, encrypted = false } of entries) {
    const raw = Buffer.from(data);
    const body = pack ? deflateRawSync(raw) : raw;
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(encrypted ? 1 : 0, 6);
    local.writeUInt16LE(pack ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(encrypted ? 1 : 0, 8);
    record.writeUInt16LE(pack ? 8 : 0, 10);
    record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(raw.length, 24);
    record.writeUInt16LE(nameBytes.length, 28);
    record.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, body);
    central.push(record, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

const text = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder().decode(bytes) : bytes);

describe('reading a file out of a zip', () => {
  it('reads a packed file and a stored one, and finds nothing for a name it lacks', async () => {
    const zip = zipOf([
      { name: 'word/document.xml', data: 'packed '.repeat(50), pack: true },
      { name: 'stored.txt', data: 'as is', pack: false },
    ]);

    expect(text(await readZipEntry(zip, 'word/document.xml'))).toBe('packed '.repeat(50));
    expect(text(await readZipEntry(zip, 'stored.txt'))).toBe('as is');
    expect(await readZipEntry(zip, 'missing.xml')).toBeUndefined();
  });

  it('lists its files by name, each with how big it is unpacked', () => {
    const zip = zipOf([
      { name: 'word/document.xml', data: 'packed '.repeat(50), pack: true },
      { name: 'stored.txt', data: 'as is', pack: false },
    ]);

    expect(zipEntries(zip)).toEqual([
      { name: 'word/document.xml', size: 350 },
      { name: 'stored.txt', size: 5 },
    ]);
  });

  it("refuses what isn't a zip, and an encrypted file in one", async () => {
    await expect(readZipEntry(new TextEncoder().encode('%PDF-1.7 not a zip'), 'x')).rejects.toThrow(
      ZipError,
    );
    const zip = zipOf([{ name: 'secret.xml', data: 'x', pack: false, encrypted: true }]);
    await expect(readZipEntry(zip, 'secret.xml')).rejects.toThrow('The file is encrypted.');
  });

  it('agrees with zlib on what a packed file holds', async () => {
    const data = 'Experience\tCompany\n'.repeat(20);
    expect(deflateRawSync(Buffer.from(data)).length).toBeLessThan(data.length);
    const zip = zipOf([{ name: 'a.xml', data, pack: true }]);
    expect(text(await readZipEntry(zip, 'a.xml'))).toBe(data);
  });
});
