/*
 * The picture in an .ico file, which many sites still give as theirs and no image library here
 * reads. It holds one in several sizes, each a PNG or a bitmap without its file's own header.
 */

/** A picture as bytes a pixel: red, green, blue and how opaque it is, from its top left. */
export interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Whether a file is an .ico. */
export const isIco = (file: Buffer) =>
  file.length > 22 && file.readUInt32LE(0) === 0x00_01_00_00 && file.readUInt16LE(4) > 0;

/** The sizes of its pictures are written in a byte each, where 0 is 256. */
const MOST = 256;

/** A bitmap as an .ico has one: its rows from the bottom up, then which of its pixels are hidden. */
function fromBitmap(file: Buffer): Pixels | undefined {
  const start = file.readUInt32LE(0);
  const width = file.readInt32LE(4);
  // The hidden ones are counted as more rows.
  const height = file.readInt32LE(8) / 2;
  const bits = file.readUInt16LE(14);
  if (![1, 4, 8, 24, 32].includes(bits) || !(width > 0 && width <= MOST && height <= MOST)) {
    return undefined;
  }
  const byteAt = (at: number) => file[at] ?? 0;
  const colours = bits <= 8 ? file.readUInt32LE(32) || 2 ** bits : 0;
  const pixels = start + 4 * colours;
  // Every row is filled up to four bytes.
  const rowOf = (each: number) => 4 * Math.ceil((width * each) / 32);
  const hidden = pixels + rowOf(bits) * height;
  const data = new Uint8Array(4 * width * height);
  let seen = 0;
  for (let y = 0; y < height; y += 1) {
    const row = height - 1 - y;
    for (let x = 0; x < width; x += 1) {
      const at = pixels + row * rowOf(bits) + ((x * bits) >> 3);
      const shift = 8 - bits - ((x * bits) % 8);
      const colour = bits <= 8 ? start + 4 * ((byteAt(at) >> shift) & (2 ** bits - 1)) : at;
      const to = 4 * (y * width + x);
      data.set([byteAt(colour + 2), byteAt(colour + 1), byteAt(colour)], to);
      data[to + 3] = bits === 32 ? byteAt(colour + 3) : 0;
      seen = Math.max(seen, data[to + 3] ?? 0);
    }
  }
  // Only those of 32 bits can say how opaque a pixel is, and some of them say none is.
  if (seen > 0) return { data, width, height };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isHidden =
        (byteAt(hidden + (height - 1 - y) * rowOf(1) + (x >> 3)) >> (7 - (x % 8))) & 1;
      data[4 * (y * width + x) + 3] = isHidden === 1 ? 0 : 255;
    }
  }
  return { data, width, height };
}

/** The largest picture in an .ico: a PNG file as it is, or its pixels. */
export function largestIn(file: Buffer): Buffer | Pixels | undefined {
  const all = Array.from({ length: file.readUInt16LE(4) }, (_, at) => {
    const entry = 6 + 16 * at;
    const from = file.readUInt32LE(entry + 12);
    return {
      width: file.readUInt8(entry) || MOST,
      bits: file.readUInt16LE(entry + 6),
      picture: file.subarray(from, from + file.readUInt32LE(entry + 8)),
    };
  });
  const [largest] = all.sort((a, b) => b.width - a.width || b.bits - a.bits);
  if (largest === undefined) return undefined;
  const { picture } = largest;
  return picture.toString('latin1', 1, 4) === 'PNG' ? picture : fromBitmap(picture);
}
