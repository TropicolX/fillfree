import sharp, { type Sharp } from 'sharp';
import { isIco, largestIn, type Pixels } from './logo-ico';
import { aspectOf, symbolIn, type Box, type Colour } from './logo-symbol';

/*
 * A company's logo as it's shown beside its jobs: a small square picture, made from whatever it has.
 */

/** How wide and high it's kept, in pixels: the tile it's shown on, on a screen with two to each. */
export const LOGO_SIZE = 88;
/** The room left around one that isn't made to fill a tile. */
const MARGIN = 8;
/** What one that's light with nothing behind it is put on, as it was made for a dark page. */
const DARK: Colour = [0x1c, 0x1c, 0x28];
const WHITE: Colour = [255, 255, 255];

/** How large the picture is looked at: more would show no more of it on a tile. */
const LOOKED_AT = 512;
/** The most pixels a file may unfold to. */
const MOST_PIXELS = 50_000_000;
/** The most a small one is drawn larger than it is: past this it's a blur. */
const MOST_GROWN = 2;

export interface DrawnLogo {
  /** The picture, as a WebP file. */
  webp: Buffer;
  /** How well what it was made from suits a tile: the higher, the better, from 1 to `BEST`. */
  rank: number;
}
/** The rank of one that's square, and as large as it's shown: no other would do better. */
export const BEST = 5;
/** The least rank of a square one that isn't tiny. Those that are wider than high are below it. */
export const SQUARE = 4;

/** The rank of the symbol of a wide one, and the least it is long. */
const [SYMBOL, LEAST_SYMBOL] = [3, 32];

/** How well a logo so long, and so much longer than it's high, suits a tile, if it does at all. */
function rankOf(longest: number, aspect: number): number | undefined {
  if (aspect <= 1.4)
    return longest >= 60 ? BEST : longest >= 32 ? 4 : longest >= 24 ? 1 : undefined;
  // Its name can't be read once it's as small as a tile makes it.
  if (aspect > 4.5 || longest < 60) return undefined;
  return aspect <= 2.5 ? 3 : 2;
}

/** Opens a file, whatever kind of picture it is. One that's drawn in lines is made as large as needed. */
async function opened(file: Buffer): Promise<Sharp | undefined> {
  const limits = { limitInputPixels: MOST_PIXELS };
  if (isIco(file)) {
    const largest = largestIn(file);
    if (largest === undefined || Buffer.isBuffer(largest)) return largest && sharp(largest, limits);
    const { data, width, height } = largest;
    return sharp(data, { raw: { width, height, channels: 4 } });
  }
  // Its size is only read here, so one too large to unfold can still say it's drawn in lines.
  const { width, height } = await sharp(file, { limitInputPixels: false }).metadata();
  // Only one that is has a density to be opened at, of 1 at the least.
  const density = Math.max(1, (72 * LOOKED_AT) / Math.max(width, height));
  return sharp(file, { ...limits, density });
}

/**
 * Up to where a pixel isn't solid. Where an icon meets its shadow, one is most of the way to opaque
 * and still part grey.
 */
const SOLID = 230;

/** How round an icon's corners are at most, by the length of its side. A circle's are half of it. */
const ROUNDEST = 0.36;
/** Whether a place on a picture is one that's cut off where its corners are that round. */
function isCutRound(x: number, y: number): boolean {
  /** How far into a corner it is, from where that begins on each side. */
  const into = (at: number) => Math.max(0, ROUNDEST - Math.min(at, 1 - at));
  return Math.hypot(into(x), into(y)) > ROUNDEST;
}

/** What's known of a picture's edge: its colour, whether it has only one, and whether it's a ground. */
function edgeOf({ data, width, height }: Pixels) {
  const at: number[] = [];
  for (let x = 0; x < width; x += 1) at.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) at.push(y * width, y * width + width - 1);
  const sum = [0, 0, 0];
  let opaque = 0;
  for (const pixel of at) {
    const alpha = data[4 * pixel + 3] ?? 0;
    opaque += alpha;
    for (const part of [0, 1, 2]) {
      sum[part] = (sum[part] ?? 0) + (data[4 * pixel + part] ?? 0) * alpha;
    }
  }
  const [red = 0, green = 0, blue = 0] = sum.map((one) => Math.round(one / Math.max(opaque, 1)));
  const colour: Colour = [red, green, blue];
  const like = at.filter((pixel) => isLike(data, pixel, colour)).length;
  let missing = 0;
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const [across, down] = [pixel % width, Math.floor(pixel / width)];
    const isThere = (data[4 * pixel + 3] ?? 0) > SOLID;
    if (!isThere && !isCutRound((across + 0.5) / width, (down + 0.5) / height)) missing += 1;
  }
  return {
    colour,
    isPlain: like > at.length * 0.9,
    // What's see-through but in its corners is a part of the logo's shape.
    isOpaque: missing <= 0.005 * width * height,
  };
}

/** Whether a pixel looks the same as a colour behind the picture. */
function isLike(data: Uint8Array, pixel: number, colour: Colour): boolean {
  const alpha = (data[4 * pixel + 3] ?? 0) / 255;
  return colour.every(
    (one, part) => Math.abs((data[4 * pixel + part] ?? 0) - one) * alpha <= NOTICED,
  );
}
/** How far apart two colours' parts can be and still look the same, as in a JPEG's white. */
const NOTICED = 24;

/** Whether a pixel is as good as `behind`, or where nothing is, as faint as `faint`. */
const isBare = (data: Uint8Array, pixel: number, behind?: Colour, faint = NOTICED) =>
  behind === undefined ? (data[4 * pixel + 3] ?? 0) <= faint : isLike(data, pixel, behind);

/**
 * The part of a picture that has something on it: all but what's as good as `behind`, or where
 * nothing is, all but what's as faint as `faint`.
 */
function boxOf(picture: Pixels, behind?: Colour, faint = NOTICED): Box | undefined {
  const { data, width, height } = picture;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (isBare(data, y * width + x, behind, faint)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) return undefined;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** A picture cut to what's less faint than `faint`, so that its edge is the logo's own. */
function cutTo(picture: Pixels, faint: number): Pixels | undefined {
  const box = boxOf(picture, undefined, faint);
  if (box === undefined) return undefined;
  const { left, top, width, height } = box;
  const data = new Uint8Array(4 * width * height);
  for (let y = 0; y < height; y += 1) {
    const from = 4 * ((top + y) * picture.width + left);
    data.set(picture.data.subarray(from, from + 4 * width), 4 * y * width);
  }
  return { data, width, height };
}

/**
 * The icon a picture is of, if it's one, less any shadow it has: cut to what's solid, with what's
 * left of the shadow in its corners cleared. Any other logo keeps what's faint of it.
 */
function iconIn(whole: Pixels): Pixels | undefined {
  const [seen, solid] = [boxOf(whole), cutTo(whole, SOLID)];
  if (seen === undefined || solid === undefined || !edgeOf(solid).isOpaque) return undefined;
  // A shadow is only a little more than its icon, where a logo's paler parts can be most of it.
  if (solid.width * solid.height < 0.6 * seen.width * seen.height) return undefined;
  const { data } = solid;
  for (let alpha = 3; alpha < data.length; alpha += 4) {
    if ((data[alpha] ?? 0) <= SOLID) data[alpha] = 0;
  }
  return solid;
}

/** Whether a part of a picture is one plain square: a colour, and no logo. */
function isBlock({ data, width }: Pixels, box: Box): boolean {
  const pixels = Array.from({ length: box.width * box.height }, (_, at) => {
    const row = box.top + Math.floor(at / box.width);
    return row * width + box.left + (at % box.width);
  });
  const middle = pixels[Math.floor(pixels.length / 2)] ?? 0;
  const [red = 0, green = 0, blue = 0] = data.subarray(4 * middle, 4 * middle + 3);
  const like = pixels.filter((pixel) => isLike(data, pixel, [red, green, blue]));
  return like.length > pixels.length * 0.97;
}

/** Whether what's on a picture is so light that it wouldn't show on white. */
function isLight({ data }: Pixels): boolean {
  let [light, opaque] = [0, 0];
  for (let at = 0; at < data.length; at += 4) {
    const [red = 0, green = 0, blue = 0, alpha = 0] = data.subarray(at, at + 4);
    light += (0.2126 * red + 0.7152 * green + 0.0722 * blue) * alpha;
    opaque += alpha;
  }
  return light > 205 * opaque;
}

/** The colour behind a picture that's cut close to its logo: a corner's, that most of its edge has. */
function groundOf({ data, width, height }: Pixels): Colour | undefined {
  const edge: number[] = [];
  for (let x = 0; x < width; x += 1) edge.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) edge.push(y * width, y * width + width - 1);
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((pixel): Colour => {
    const [red = 0, green = 0, blue = 0] = data.subarray(4 * pixel, 4 * pixel + 3);
    return [red, green, blue];
  });
  return corners.find(
    (colour) => edge.filter((pixel) => isLike(data, pixel, colour)).length > edge.length / 2,
  );
}

/** Draws a logo from a file, or gives nothing where the file is no picture, or none that would do. */
export async function drawLogo(file: Buffer): Promise<DrawnLogo | undefined> {
  try {
    return await drawn(file);
  } catch {
    // Not a picture after all, or a broken one.
    return undefined;
  }
}

async function drawn(file: Buffer): Promise<DrawnLogo | undefined> {
  const from = await opened(file);
  if (from === undefined) return undefined;
  const { data: all, info } = await from
    // Turned as a browser would show it, where it's a photograph that says it lies on its side.
    .autoOrient()
    .resize(LOOKED_AT, LOOKED_AT, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const whole: Pixels = { data: all, width: info.width, height: info.height };
  const picture = iconIn(whole) ?? whole;
  const { data, width, height } = picture;

  const edge = edgeOf(picture);
  const box = boxOf(picture, edge.isOpaque && edge.isPlain ? edge.colour : undefined);
  if (box === undefined) return undefined;
  const isWhite = edge.isPlain && edge.colour.every((part) => part > 235);
  if (isWhite && isBlock(picture, box)) return undefined;
  // One made as an app's icon fills the tile as it does its own square.
  const fills = edge.isOpaque && !isWhite && aspectOf(picture) < 1.1;
  const ground = edge.isOpaque ? groundOf(picture) : undefined;
  const symbol =
    !fills && box.width > 1.8 * box.height
      ? symbolIn(picture, box, (pixel) => isBare(data, pixel, ground))
      : undefined;
  const isSymbol = symbol !== undefined && Math.max(symbol.width, symbol.height) >= LEAST_SYMBOL;
  const itself = fills ? { left: 0, top: 0, width, height } : box;
  const part = isSymbol ? symbol : itself;
  const longest = Math.max(part.width, part.height);
  const rank = isSymbol ? SYMBOL : rankOf(longest, aspectOf(part));
  if (rank === undefined) return undefined;

  const seenThrough = isLight(picture) ? DARK : WHITE;
  const itsOwn = edge.isPlain || fills ? edge.colour : (ground ?? WHITE);
  const behind = edge.isOpaque ? itsOwn : seenThrough;
  const room = fills ? LOGO_SIZE : LOGO_SIZE - 2 * MARGIN;
  // One with a scene to its edges would show where it ends.
  const size = fills && !edge.isPlain ? room : Math.min(room, MOST_GROWN * longest);
  const logo = await sharp(data, { raw: { width, height, channels: 4 } })
    .extract(part)
    .resize(size, size, { fit: 'inside' })
    .png()
    .toBuffer();
  const [r, g, b] = behind;
  const tile = await sharp({
    create: { width: LOGO_SIZE, height: LOGO_SIZE, channels: 3, background: { r, g, b } },
  })
    .composite([{ input: logo, gravity: 'centre' }])
    .png()
    .toBuffer();
  // Flat colours are smaller kept exactly, and shaded ones are smaller kept roughly.
  const [exact, rough] = await Promise.all([
    sharp(tile).webp({ lossless: true, effort: 6 }).toBuffer(),
    sharp(tile).webp({ quality: 80, effort: 6 }).toBuffer(),
  ]);
  return { webp: exact.length <= rough.length ? exact : rough, rank };
}
