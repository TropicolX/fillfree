import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { BEST, drawLogo, LOGO_SIZE, LAST } from './logo-image';

/* Made-up logos: plain shapes, drawn here. */

const svg = (width: number, height: number, inside: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}">` +
      `${inside}</svg>`,
  );
const png = (width: number, height: number, inside: string) =>
  sharp(svg(width, height, inside))
    .png()
    .toBuffer();
const box = (fill: string, x: number, y: number, width: number, height: number) =>
  `<rect x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}" fill="${fill}"/>`;
const oval = (fill: string, x: number, y: number, width: number, height: number) =>
  `<svg x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}">` +
  `<ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="${fill}"/></svg>`;

/** What's at a place on the tile a file is drawn as, in the names below. */
async function shown(file: Buffer) {
  const logo = await drawLogo(file);
  if (logo === undefined) return undefined;
  const { data, info } = await sharp(logo.webp).raw().toBuffer({ resolveWithObject: true });
  expect([info.format, info.width, info.height]).toEqual(['raw', LOGO_SIZE, LOGO_SIZE]);
  const at = (x: number, y: number) => {
    const from = info.channels * (y * info.width + x);
    return nameOf([...data.subarray(from, from + 3)]);
  };
  return { rank: logo.rank, at };
}
const NAMES: Readonly<Record<string, readonly number[]>> = {
  white: [255, 255, 255],
  dark: [28, 28, 40],
  blue: [0, 60, 200],
  red: [200, 30, 40],
  'pale blue': [153, 177, 233],
  'pale red': [233, 165, 169],
};
const nameOf = (colour: number[]) =>
  Object.keys(NAMES).find((name) =>
    NAMES[name]?.every((part, at) => Math.abs(part - (colour[at] ?? 0)) < 30),
  ) ?? colour.join(' ');
const [BLUE, RED] = ['rgb(0,60,200)', 'rgb(200,30,40)'];
const MIDDLE = LOGO_SIZE / 2;

describe('a drawn logo', () => {
  it('fills its tile where it’s made as an app’s icon is', async () => {
    const icon = await shown(
      await png(180, 180, box(BLUE, 0, 0, 180, 180) + box(RED, 60, 60, 60, 60)),
    );
    expect(icon?.rank).toBe(BEST);
    expect([icon?.at(0, 0), icon?.at(MIDDLE, MIDDLE), icon?.at(87, 87)]).toEqual([
      'blue',
      'red',
      'blue',
    ]);
  });

  it('has no white corners where the icon’s are cut round', async () => {
    for (const corner of [40, 64]) {
      const round = `<rect width="180" height="180" rx="${String(corner)}" fill="${BLUE}"/>`;
      const icon = await shown(await png(180, 180, round + box(RED, 60, 60, 60, 60)));
      expect([icon?.at(0, 0), icon?.at(MIDDLE, MIDDLE)]).toEqual(['blue', 'red']);
    }
  });

  it('is on the colour of its edges where the corners are cut round and it’s wide', async () => {
    const round = `<rect width="400" height="200" rx="40" fill="${BLUE}"/>`;
    const logo = await shown(await png(400, 200, round + oval(RED, 100, 50, 200, 100)));
    expect([logo?.at(2, 2), logo?.at(MIDDLE, MIDDLE)]).toEqual(['blue', 'red']);
  });

  it('fills its tile where an icon has a see-through border', async () => {
    for (const room of [1, 2, 20]) {
      const side = 180 - 2 * room;
      const icon = `<rect x="${String(room)}" y="${String(room)}" width="${String(side)}" height="${String(side)}" rx="40" fill="${BLUE}"/>`;
      const logo = await shown(await png(180, 180, icon + oval(RED, 60, 60, 60, 60)));
      expect([logo?.at(0, 0), logo?.at(2, MIDDLE), logo?.at(MIDDLE, MIDDLE)]).toEqual([
        'blue',
        'blue',
        'red',
      ]);
    }
  });

  it('fills its tile where an icon has a soft shadow', async () => {
    const shadow = (blur: number, much: number) =>
      `<filter id="a"><feDropShadow dx="0" dy="${String(blur)}" stdDeviation="${String(blur)}" flood-opacity="${String(much)}"/></filter>`;
    const icon = (blur: number, much: number) =>
      `${shadow(blur, much)}<rect x="8" y="8" width="164" height="164" rx="36" fill="${BLUE}" filter="url(#a)"/>`;
    const deep =
      '<filter id="a" height="2"><feDropShadow dx="0" dy="20" stdDeviation="4" flood-opacity="0.5"/></filter>' +
      `<rect x="20" y="8" width="140" height="140" rx="30" fill="${BLUE}" filter="url(#a)"/>`;
    for (const drawn of [icon(2, 0.3), icon(4, 0.4), deep]) {
      const logo = await shown(await png(180, 180, drawn + oval(RED, 60, 60, 60, 60)));
      expect([logo?.at(0, 0), logo?.at(1, MIDDLE), logo?.at(MIDDLE, 87)]).toEqual([
        'blue',
        'blue',
        'blue',
      ]);
    }
  });

  it('has its mark in the middle where a white icon has a shadow', async () => {
    const shadow = '<feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity="0.4"/>';
    const icon = `<filter id="a">${shadow}</filter><rect x="8" y="8" width="164" height="164" rx="36" fill="#fff" filter="url(#a)"/>`;
    const logo = await shown(await png(180, 180, icon + oval(RED, 60, 60, 60, 60)));
    expect(logo?.rank).toBe(BEST);
    const down = [4, 10, MIDDLE, 77, 83].map((y) => logo?.at(MIDDLE, y));
    expect(down).toEqual(['white', 'red', 'red', 'red', 'white']);
  });

  it('keeps what’s cut out of an icon', async () => {
    const icon = (x: number) =>
      `<path fill="${BLUE}" fill-rule="evenodd" d="M0 0h180v180h-180zM${String(x)} 40v100h12v-100z"/>`;
    const middle = await shown(await png(180, 180, icon(84)));
    expect([middle?.rank, middle?.at(MIDDLE, MIDDLE), middle?.at(60, MIDDLE)]).toEqual([
      BEST,
      'white',
      'blue',
    ]);
    // Near its side, and with something else on it.
    const side = await shown(await png(180, 180, icon(26) + oval(RED, 80, 80, 20, 20)));
    expect([side?.at(21, MIDDLE), side?.at(MIDDLE, MIDDLE)]).toEqual(['white', 'red']);
  });

  it('keeps a round logo round', async () => {
    const round = await shown(
      await png(180, 180, oval(BLUE, 0, 0, 180, 180) + box(RED, 60, 60, 60, 60)),
    );
    expect([round?.at(14, 14), round?.at(MIDDLE, 14), round?.at(MIDDLE, MIDDLE)]).toEqual([
      'white',
      'blue',
      'red',
    ]);
  });

  it('keeps the shape of a logo that’s nearly square', async () => {
    // A speech bubble with a short tail, and a chip with pins all round.
    const bubble = box(BLUE, 0, 0, 180, 164) + box(BLUE, 30, 164, 20, 16);
    const pins = [20, 60, 100, 140].map(
      (at) => box(BLUE, at, 0, 20, 180) + box(BLUE, 0, at, 180, 20),
    );
    const chip = box(BLUE, 16, 16, 148, 148) + pins.join('');
    // The tile has 8 pixels of room, and 72 for the logo.
    const tail = await shown(await png(180, 180, bubble));
    expect([tail?.at(24, 77), tail?.at(40, 77), tail?.at(12, 77)]).toEqual([
      'blue',
      'white',
      'white',
    ]);
    const pinned = await shown(await png(180, 180, chip));
    expect([pinned?.at(20, 10), pinned?.at(28, 10), pinned?.at(10, 28)]).toEqual([
      'blue',
      'white',
      'white',
    ]);
  });

  it('keeps the paler parts of a logo that’s solid in one', async () => {
    const pale = (x: number, y: number) =>
      box(BLUE, x, y, 80, 80).replace('/>', ' opacity="0.4"/>');
    const grid = box(BLUE, 0, 0, 80, 80) + pale(100, 0) + pale(0, 100) + pale(100, 100);
    const logo = await shown(await png(180, 180, grid));
    expect([logo?.at(20, 20), logo?.at(MIDDLE, 20), logo?.at(20, 68)]).toEqual([
      'blue',
      'white',
      'pale blue',
    ]);
  });

  it('keeps what’s faint of a logo with nothing behind it', async () => {
    const faint = oval(RED, 60, 10, 60, 50).replace('/>', ' opacity="0.4"/>');
    const logo = await shown(await png(180, 180, faint + oval(BLUE, 60, 110, 60, 60)));
    // As high as both together, so neither comes to the middle of the tile.
    expect([logo?.at(MIDDLE, MIDDLE), logo?.at(MIDDLE, 70)]).toEqual(['white', 'blue']);
    const small = oval(RED, 10, 75, 30, 30).replace('/>', ' opacity="0.4"/>');
    const mostly = await shown(await png(180, 180, small + oval(BLUE, 60, 60, 110, 60)));
    expect([mostly?.at(15, MIDDLE), mostly?.at(70, MIDDLE)]).toEqual(['pale red', 'blue']);
  });

  it('is turned as its file says it’s shown', async () => {
    const halves = await png(180, 180, box(BLUE, 0, 0, 180, 90) + box(RED, 0, 90, 180, 90));
    const onItsSide = await sharp(halves).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const logo = await shown(onItsSide);
    expect([logo?.at(5, MIDDLE), logo?.at(82, MIDDLE)]).toEqual(['red', 'blue']);
  });

  it.each([180, 32])('fills its tile with a scene, from %i pixels', async (size) => {
    const half = size / 2;
    const scene = box(BLUE, 0, 0, half, size) + box(RED, half, 0, half, size);
    const logo = await shown(await png(size, size, scene));
    expect([logo?.at(2, 2), logo?.at(85, 85)]).toEqual(['blue', 'red']);
  });

  it('has corners like its edges where those have more than one colour', async () => {
    const [cut, other] = [
      '<clipPath id="a"><rect width="180" height="180" rx="40"/></clipPath>',
      90,
    ];
    const icon = (left: string, right: string) => {
      const halves = box(left, 0, 0, other, 180) + box(right, other, 0, 90, 180);
      return png(180, 180, `${cut}<g clip-path="url(#a)">${halves}</g>`);
    };
    expect((await shown(await icon(BLUE, 'rgb(0,60,150)')))?.at(0, 0)).toBe('blue');
    // With no colour that most of them have, it's between those there are.
    const halves = await shown(await icon(BLUE, RED));
    expect([halves?.at(0, 0), halves?.at(20, 20), halves?.at(70, 20)]).not.toContain('white');
  });

  it('fills its tile where an icon is mostly white, and has something at its edge', async () => {
    const inside =
      box('#fff', 0, 0, 180, 180) + box(BLUE, 0, 0, 180, 40) + oval(RED, 70, 90, 40, 40);
    const logo = await shown(await png(180, 180, inside));
    expect([logo?.at(2, 2), logo?.at(2, 85)]).toEqual(['blue', 'white']);
  });

  it('is on white where it’s wide and has no colour behind it', async () => {
    const stripes = [BLUE, RED, 'rgb(28,28,40)'].map((fill, at) =>
      box(fill, 100 * at, 0, 100, 150),
    );
    const logo = await shown(await png(300, 150, stripes.join('')));
    const across = [12, MIDDLE, 76].map((x) => logo?.at(x, MIDDLE));
    expect([logo?.at(2, 2), ...across]).toEqual(['white', 'blue', 'red', 'dark']);
  });

  it('keeps its shape where that comes to its edges', async () => {
    const bars = [0, 120].map((x) => box(BLUE, x, 0, 60, 180)).join('');
    const logo = await shown(await png(180, 180, bars + box(BLUE, 0, 60, 180, 60)));
    expect([logo?.at(2, 2), logo?.at(12, 12), logo?.at(MIDDLE, 12)]).toEqual([
      'white',
      'blue',
      'white',
    ]);
  });

  it.each([
    ['nothing', ''],
    ['white', box('#fff', 0, 0, 200, 200)],
  ])('has the same room around it whatever it had, with %s behind it', async (_, behind) => {
    const logo = await shown(await png(200, 200, behind + oval(BLUE, 90, 20, 60, 60)));
    expect(logo?.rank).toBe(BEST);
    const across = [4, 10, MIDDLE, 77, 83].map((x) => logo?.at(x, MIDDLE));
    expect(across).toEqual(['white', 'blue', 'blue', 'blue', 'white']);
  });

  it('is on the dark where it’s made for a dark page', async () => {
    const logo = await shown(await png(100, 100, oval('#fff', 20, 20, 60, 60)));
    expect([logo?.at(2, 2), logo?.at(MIDDLE, MIDDLE)]).toEqual(['dark', 'white']);
  });

  it('is on white where it’s only pale', async () => {
    const logo = await shown(await png(100, 100, oval('#bbb', 20, 20, 60, 60)));
    expect(logo?.at(2, 2)).toBe('white');
  });

  it('is on its own colour where it’s wide and has one', async () => {
    const logo = await shown(
      await png(400, 200, box(BLUE, 0, 0, 400, 200) + box(RED, 100, 50, 200, 100)),
    );
    expect([logo?.at(2, 2), logo?.at(MIDDLE, MIDDLE)]).toEqual(['blue', 'red']);
  });

  it('is on white where it’s no square and has something at its edges', async () => {
    const page = box('#fff', 0, 0, 400, 200) + oval(RED, 90, 40, 160, 80);
    const logo = await shown(await png(400, 200, page + box(BLUE, 0, 150, 400, 50)));
    expect([logo?.at(MIDDLE, 2), logo?.at(MIDDLE, 54)]).toEqual(['white', 'blue']);
  });

  it('is never drawn much larger than it was', async () => {
    const logo = await shown(await png(24, 24, oval(BLUE, 0, 0, 24, 24)));
    expect(logo?.rank).toBe(1);
    const across = [18, 24, MIDDLE, 63, 69].map((x) => logo?.at(x, MIDDLE));
    expect(across).toEqual(['white', 'blue', 'blue', 'blue', 'white']);
  });

  /** A round symbol with a name after it, `height` high and `gap` apart, in a picture's middle. */
  const withName = (height: number, room = 0, gap = 0.2 * height) => {
    const letter = (at: number) =>
      box(
        BLUE,
        room + (1 + 0.4 * at) * height + gap,
        room + 0.2 * height,
        0.3 * height,
        0.6 * height,
      );
    const letters = Array.from({ length: 6 }, (_, at) => letter(at)).join('');
    const width = Math.ceil(3.4 * height + gap) + 2 * room;
    return { width, inside: oval(RED, room, room, height, height) + letters };
  };

  it('is its symbol where a wide one starts with it, whatever it’s on', async () => {
    const { width, inside } = withName(100, 10);
    const behind = [
      ['', 'white'],
      [box('#fff', 0, 0, width, 120), 'white'],
      [box('rgb(28,28,40)', 0, 0, width, 120), 'dark'],
    ] as const;
    for (const [ground, colour] of behind) {
      const logo = await shown(await png(width, 120, ground + inside));
      expect(logo?.rank).toBe(3);
      const places = [logo?.at(MIDDLE, 9), logo?.at(MIDDLE, 78), logo?.at(9, MIDDLE)];
      expect([...places, logo?.at(78, MIDDLE)]).toEqual(['red', 'red', 'red', 'red']);
      expect([logo?.at(2, 2), logo?.at(85, MIDDLE), logo?.at(12, 12)]).toEqual([
        colour,
        colour,
        colour,
      ]);
    }
  });

  it('is its symbol where all of it is black too', async () => {
    const { width, inside } = withName(100);
    const black = inside.replaceAll(BLUE, '#000').replaceAll(RED, '#000');
    const logo = await shown(await png(width, 100, black));
    expect([logo?.rank, logo?.at(MIDDLE, 9), logo?.at(12, 12)]).toEqual([3, '0 0 0', 'white']);
  });

  it('is an app’s icon as it is, with whatever is on it', async () => {
    const { width, inside } = withName(40, 10);
    const ground = box('rgb(28,28,40)', 0, 0, width, width);
    const logo = await shown(await png(width, width, ground + inside));
    expect([logo?.rank, logo?.at(MIDDLE, MIDDLE)]).toEqual([BEST, 'dark']);
  });

  it('is its symbol on its own colour too where that’s cut close to it', async () => {
    const { width, inside } = withName(100);
    const ground = box('rgb(28,28,40)', 0, 0, width, 100);
    const round = await shown(await png(width, 100, ground + inside));
    expect([round?.rank, round?.at(MIDDLE, MIDDLE), round?.at(12, 12)]).toEqual([3, 'red', 'dark']);
    // One that fills two of its corners is on what's in the others.
    const square = await shown(await png(width, 100, ground + inside + box(RED, 0, 0, 100, 100)));
    expect([square?.rank, square?.at(12, 12), square?.at(2, 2)]).toEqual([3, 'red', 'dark']);
  });

  it('is its symbol, as large as it comes, wherever the picture is cut', async () => {
    // Close above and below it, with room at its sides.
    for (const room of [0, 20, 60]) {
      const { width, inside } = withName(100);
      const whole = width + 2 * room;
      const moved = `<svg x="${String(room)}" width="${String(width)}" height="100">${inside}</svg>`;
      const square = box(RED, room, 0, 100, 100);
      const ground = box('rgb(28,28,40)', 0, 0, whole, 100);
      const logo = await shown(await png(whole, 100, ground + moved + square));
      expect([logo?.at(9, MIDDLE), logo?.at(78, MIDDLE), logo?.at(9, 9)]).toEqual([
        'red',
        'red',
        'red',
      ]);
    }
  });

  it.each([10, 40, 60])('is its symbol on a ground with corners cut %i px round', async (round) => {
    const { width, inside } = withName(100, 20);
    const badge = `<rect width="${String(width)}" height="140" rx="${String(round)}" fill="rgb(28,28,40)"/>`;
    const plain = await shown(await png(width, 140, badge + inside));
    expect([plain?.at(MIDDLE, 9), plain?.at(2, 2)]).toEqual(['red', 'dark']);
    // With something at its edge too.
    const line = box(BLUE, 0.6 * width, 130, 0.2 * width, 10);
    const lined = await shown(await png(width, 140, badge + inside + line));
    expect([lined?.at(MIDDLE, 9), lined?.at(2, 2)]).toEqual(['red', 'dark']);
  });

  it('is its symbol where the whole of it would be too wide', async () => {
    const { width, inside } = withName(100);
    const more = Array.from({ length: 5 }, (_, at) => box(BLUE, width + 10 + 40 * at, 20, 30, 60));
    expect(await shown(await png(width + 210, 100, more.join('')))).toBeDefined();
    const wide = await png(width + 210, 100, inside + more.join(''));
    expect((await shown(wide))?.at(MIDDLE, 9)).toBe('red');
  });

  it('is all of it where the symbol is tiny, or it’s hardly wide', async () => {
    for (const [height, isSymbol] of [
      [31, false],
      [32, true],
    ] as const) {
      const { width, inside } = withName(height);
      const logo = await shown(await png(width, height, inside));
      expect(logo?.at(MIDDLE, 20)).toBe(isSymbol ? 'red' : 'white');
    }
    for (const [name, isSymbol] of [
      [68, false],
      [72, true],
    ] as const) {
      const short = oval(RED, 0, 0, 100, 100) + box(BLUE, 110, 20, name, 60);
      const logo = await shown(await png(110 + name, 100, short));
      expect(logo?.at(MIDDLE, 12)).toBe(isSymbol ? 'red' : 'white');
    }
  });

  it.each([10, 8000, 40_000])('is made from one drawn in lines, %i wide', async (size) => {
    const part = (share: number) => share * size;
    const inside = box(RED, part(0.3), part(0.3), part(0.4), part(0.4));
    const logo = await shown(svg(size, size, box(BLUE, 0, 0, size, size) + inside));
    expect(logo?.rank).toBe(BEST);
    expect([logo?.at(1, 1), logo?.at(MIDDLE, MIDDLE)]).toEqual(['blue', 'red']);
  });

  it('suits a tile less the wider it is, and the smaller it is', async () => {
    const ranks = await Promise.all(
      [
        [60, 60],
        [84, 60],
        [59, 59],
        [32, 32],
        [31, 31],
        [24, 24],
        [90, 60],
        [60, 90],
        [150, 60],
        [160, 60],
        [270, 60],
        [60, 30],
        [59, 30],
        [32, 14],
        [275, 60],
        [270, 30],
        [60, 23],
      ].map(async ([width = 0, height = 0]) =>
        drawLogo(await png(300, 300, oval(BLUE, 5, 5, width, height))),
      ),
    );
    expect(ranks.map((logo) => logo?.rank)).toEqual([
      ...[5, 5, 4, 4, 1, 1, 3, 3, 3, 2, 2, 3],
      ...[LAST, LAST, LAST, LAST, 2],
    ]);
  });

  it('has less room around it where it’s wide', async () => {
    const wide = await shown(await png(300, 150, oval(BLUE, 0, 0, 300, 119)));
    const less = await shown(await png(300, 150, oval(BLUE, 0, 0, 300, 121)));
    expect([wide?.at(5, MIDDLE), less?.at(5, MIDDLE), less?.at(9, MIDDLE)]).toEqual([
      'blue',
      'white',
      'blue',
    ]);
  });

  it.each([
    ['too small', () => png(100, 100, oval(BLUE, 5, 5, 23, 23))],
    ['a name too wide to read', () => png(500, 300, oval(BLUE, 5, 5, 455, 50))],
    ['a wide one too small to read', () => png(100, 100, oval(BLUE, 5, 5, 59, 23))],
    ['one that’s tiny, and not square', () => png(100, 100, oval(BLUE, 5, 5, 31, 16))],
    ['a plain square', () => png(100, 100, box(BLUE, 9, 9, 60, 60))],
    [
      'a plain square on white',
      () => png(100, 100, box('#fff', 0, 0, 100, 100) + box(BLUE, 9, 9, 60, 60)),
    ],
    ['all one colour', () => png(100, 100, box(BLUE, 0, 0, 100, 100))],
    ['empty', () => png(100, 100, '')],
    [
      'too large to open',
      () =>
        png(100, 100, oval(BLUE, 9, 9, 60, 60)).then((one) => sharp(one).resize(7200).toBuffer()),
    ],
    ['a web page', () => Promise.resolve(Buffer.from('<!doctype html><title>Not found</title>'))],
    ['no file at all', () => Promise.resolve(Buffer.alloc(0))],
    ['cut short', async () => (await png(100, 100, oval(BLUE, 9, 9, 60, 60))).subarray(0, 60)],
  ])('is none where it’s %s', async (_, file) => {
    expect(await drawLogo(await file())).toBeUndefined();
  });

  it('is kept exactly or roughly, whichever is smaller', async () => {
    const flat = box(BLUE, 0, 0, 88, 88) + box(RED, 22, 22, 44, 44);
    const kindOf = async (file: Buffer) => (await drawLogo(file))?.webp.toString('latin1', 12, 16);
    const shades =
      '<radialGradient id="a"><stop stop-color="red"/><stop offset="1"/></radialGradient>';
    const shaded = `${shades}<rect width="180" height="180" fill="url(#a)"/>`;
    expect(await kindOf(await png(88, 88, flat))).toBe('VP8L');
    expect(await kindOf(await png(180, 180, shaded))).toBe('VP8 ');
  });
});
