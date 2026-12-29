import { describe, expect, it } from 'vitest';
import { isIco, largestIn } from './logo-ico';

/** An .ico of these pictures, each with the size and the bits a pixel its entry says. */
function icoOf(...pictures: { size: number; bits?: number; picture: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let from = head.length;
  pictures.forEach(({ size, bits = 32, picture }, at) => {
    const entry = 6 + 16 * at;
    head.writeUInt8(size % 256, entry);
    head.writeUInt16LE(bits, entry + 6);
    head.writeUInt32LE(picture.length, entry + 8);
    head.writeUInt32LE(from, entry + 12);
    from += picture.length;
  });
  return Buffer.concat([head, ...pictures.map(({ picture }) => picture)]);
}

/** A bitmap as one is in an .ico, from its palette, its rows from the bottom up, and what's hidden. */
function bitmap(
  bits: number,
  [width, height]: [number, number],
  { palette = [], rows, hidden = [] }: { palette?: number[]; rows: number[]; hidden?: number[] },
): Buffer {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(width, 4);
  head.writeInt32LE(2 * height, 8);
  head.writeUInt16LE(bits, 14);
  head.writeUInt32LE(palette.length / 4, 32);
  return Buffer.concat([head, Buffer.from([...palette, ...rows, ...hidden])]);
}
/** The one picture of an .ico, by rows of its pixels. */
function pixelsOf(picture: Buffer) {
  const read = largestIn(icoOf({ size: 2, picture }));
  if (read === undefined || Buffer.isBuffer(read)) return undefined;
  const each = Array.from({ length: read.data.length / 4 }, (_, at) =>
    [...read.data.subarray(4 * at, 4 * at + 4)].join(' '),
  );
  return { size: [read.width, read.height], each };
}
const [BLUE, RED] = ['0 60 200 255', '200 30 40 255'];
const [NO_BLUE, NO_RED] = ['0 60 200 0', '200 30 40 0'];

describe('the largest picture in an .ico', () => {
  it('is the file it has, where that’s a PNG', () => {
    const png = (name: string) => Buffer.from(`\x89PNG${name}`, 'latin1');
    const file = icoOf(
      { size: 16, picture: png('small') },
      { size: 256, picture: png('large') },
      { size: 48, picture: png('middle') },
    );
    expect(isIco(file)).toBe(true);
    expect(largestIn(file)).toEqual(png('large'));
  });

  it('is the one of the most colours, of two as large', () => {
    const png = (name: string) => Buffer.from(`\x89PNG${name}`, 'latin1');
    const file = icoOf(
      { size: 32, bits: 4, picture: png('few') },
      { size: 32, bits: 32, picture: png('many') },
    );
    expect(largestIn(file)).toEqual(png('many'));
  });

  it('is read from 32 bits a pixel, with how opaque each is', () => {
    const rows = [200, 60, 0, 255, 40, 30, 200, 128, 40, 30, 200, 255, 200, 60, 0, 0];
    expect(pixelsOf(bitmap(32, [2, 2], { rows }))).toEqual({
      size: [2, 2],
      each: [RED, NO_BLUE, BLUE, '200 30 40 128'],
    });
  });

  it('is read by what’s hidden where its pixels say nothing of it', () => {
    const rows = [200, 60, 0, 0, 40, 30, 200, 0];
    const hidden = [0b0100_0000, 0, 0, 0];
    expect(pixelsOf(bitmap(32, [2, 1], { rows, hidden }))?.each).toEqual([BLUE, NO_RED]);
  });

  it('is read from 24 bits a pixel, each row filled up to four bytes', () => {
    const rows = [200, 60, 0, 40, 30, 200, 9, 9, 40, 30, 200, 200, 60, 0, 9, 9];
    const hidden = [0b1000_0000, 0, 0, 0, 0, 0, 0, 0];
    expect(pixelsOf(bitmap(24, [2, 2], { rows, hidden }))?.each).toEqual([RED, BLUE, NO_BLUE, RED]);
  });

  it.each([
    [8, [0, 1, 1, 0]],
    [4, [0b0000_0001, 0b0001_0000, 0, 0]],
    [1, [0b0110_0000, 0, 0, 0]],
  ])('is read from a palette, at %i bits a pixel', (bits, rows) => {
    const palette = [200, 60, 0, 0, 40, 30, 200, 0];
    const hidden = [0b0001_0000, 0, 0, 0];
    expect(pixelsOf(bitmap(bits, [4, 1], { palette, rows, hidden }))?.each).toEqual([
      BLUE,
      RED,
      RED,
      NO_BLUE,
    ]);
  });

  it('has as many colours as its bits can tell where it doesn’t say', () => {
    const palette = [200, 60, 0, 0, 40, 30, 200, 0];
    const file = bitmap(1, [2, 1], { palette, rows: [0b0100_0000, 0, 0, 0] });
    file.writeUInt32LE(0, 32);
    expect(pixelsOf(file)?.each).toEqual([BLUE, RED]);
  });

  it('is none where it’s of a kind that no .ico has', () => {
    expect(pixelsOf(bitmap(16, [1, 1], { rows: [0, 0, 0, 0] }))).toBeUndefined();
    expect(pixelsOf(bitmap(32, [300, 1], { rows: [] }))).toBeUndefined();
    expect(pixelsOf(bitmap(32, [1, 300], { rows: [] }))).toBeUndefined();
    expect(pixelsOf(bitmap(32, [0, 1], { rows: [] }))).toBeUndefined();
  });
});

describe('isIco', () => {
  it.each([
    ['a PNG', Buffer.from('\x89PNG\r\n\x1a\n and what follows', 'latin1')],
    ['a cursor', Buffer.concat([Buffer.from([0, 0, 2, 0, 1, 0]), Buffer.alloc(40)])],
    ['one with no pictures', Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 0]), Buffer.alloc(40)])],
    ['one cut short', Buffer.from([0, 0, 1, 0, 1, 0, 0])],
  ])('is no for %s', (_, file) => {
    expect(isIco(file)).toBe(false);
  });
});
