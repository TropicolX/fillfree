import { afterEach, describe, expect, it } from 'vitest';
import { zipOf } from '../../documents/zip-writer';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { csvIn } from './csv-file';
import { MOST_BYTES } from './csv-table';

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (read: Uint8Array | string) =>
  typeof read === 'string' ? read : new TextDecoder().decode(read);

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

describe('the CSV in a file picked to import', () => {
  it('is the file itself where it isn’t a zip', async () => {
    const csv = bytes('Title\nPurser\n');
    expect(await csvIn(csv)).toBe(csv);
  });

  it('is the CSV in a zip, Notion’s every-row file first, then the largest', async () => {
    const notion = await zipOf([
      { name: 'Applications 1a2b.csv', bytes: bytes('Title\nPurser\n') },
      { name: 'Applications 1a2b/Purser 3c4d.md', bytes: bytes('# Purser') },
      // Another database, larger: the every-row file is still the one.
      { name: 'Contacts 9z8y.csv', bytes: bytes(`Name\n${'Ama Mensah\n'.repeat(5)}`) },
      { name: 'Applications 1a2b_all.csv', bytes: bytes('Title\nPurser\nSteward\n') },
    ]);
    expect(text(await csvIn(notion))).toBe('Title\nPurser\nSteward\n');

    const two = await zipOf([
      { name: 'small.csv', bytes: bytes('Title\nPurser\n') },
      { name: 'large.csv', bytes: bytes('Title\nPurser\nSteward\nPilot\n') },
    ]);
    expect(text(await csvIn(two))).toBe('Title\nPurser\nSteward\nPilot\n');
  });

  it('looks one zip deep, as Notion’s export can hold another', async () => {
    const inner = await zipOf([{ name: 'Applications_all.csv', bytes: bytes('Title\nPurser\n') }]);
    const outer = await zipOf([{ name: 'Export-Part-1.zip', bytes: inner }]);
    expect(text(await csvIn(outer))).toBe('Title\nPurser\n');

    const deeper = await zipOf([{ name: 'Export.zip', bytes: outer }]);
    expect(await csvIn(deeper)).toBe('not-csv');
  });

  it('passes over a zip inside it that can’t be read, logging why, for a CSV beside it', async () => {
    const logged: [LogLevel, string][] = [];
    restore = setLogSink((level, message) => logged.push([level, message]));
    const inner = await zipOf([{ name: 'Applications_all.csv', bytes: bytes('Title\nPurser\n') }]);
    const outer = await zipOf([
      { name: 'Export-Part-2.zip', bytes: inner.subarray(0, inner.length - 30) },
      { name: 'applications.csv', bytes: bytes('Title\nSteward\n') },
    ]);

    expect(text(await csvIn(outer))).toBe('Title\nSteward\n');
    expect(logged).toEqual([
      ['warn', 'Applications: a zip inside a zip chosen to import wasn’t read'],
    ]);
  });

  it('passes over the Mac’s own files and hidden ones, in whatever folder', async () => {
    const zip = await zipOf([
      { name: '__MACOSX/exports/._applications.csv', bytes: bytes('x'.repeat(500)) },
      { name: 'exports/.applications.csv', bytes: bytes('x'.repeat(400)) },
      { name: 'exports/applications.csv', bytes: bytes('Title\nPurser\n') },
    ]);
    expect(text(await csvIn(zip))).toBe('Title\nPurser\n');
  });

  it('says why there’s none: no CSV in it, or one too big to read', async () => {
    expect(await csvIn(await zipOf([{ name: 'cover.docx', bytes: bytes('x') }]))).toBe('not-csv');
    expect(await csvIn(await zipOf([]))).toBe('not-csv');
    const big = await zipOf([{ name: 'applications.csv', bytes: new Uint8Array(MOST_BYTES + 1) }]);
    expect(await csvIn(big)).toBe('too-big');
  });

  it('takes a damaged zip for no CSV, logging why', async () => {
    const logged: [LogLevel, string][] = [];
    restore = setLogSink((level, message) => logged.push([level, message]));
    const zip = await zipOf([{ name: 'applications.csv', bytes: bytes('Title\nPurser\n') }]);

    expect(await csvIn(zip.subarray(0, zip.length - 30))).toBe('not-csv');
    expect(logged).toEqual([['warn', 'Applications: a zip chosen to import wasn’t read']]);
  });
});
