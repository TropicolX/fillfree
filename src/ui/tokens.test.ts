import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(here, path), 'utf8');

/**
 * Custom properties declared in each block of tokens.css: light on :root, dark under the attribute,
 * and inside dark, the sheet of light paper and the card that needs the person.
 */
function parseTokens(css: string) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (selector: string) => {
    const start = clean.indexOf(`${selector} {`);
    if (start === -1) throw new Error(`tokens.css has no ${selector} block`);
    const body = clean.slice(start, clean.indexOf('\n}', start));
    return [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      (m) => [m[1] ?? '', m[2]?.trim() ?? ''] as const,
    );
  };
  return {
    light: block(':root'),
    dark: block("[data-theme='dark']"),
    paper: block("[data-theme='dark'] [data-theme='light']"),
    card: block("[data-theme='dark'] [data-ground='attention']"),
  };
}

const tokens = parseTokens(read('tokens.css'));
const light = new Map(tokens.light);
const dark = new Map([...tokens.light, ...tokens.dark]);
/** What's on the card that needs the person, in dark. */
const card = new Map([...dark, ...tokens.card]);

/**
 * The design reference's colour table (DESIGN.md section 5.1), role by role: the token that
 * carries the role, then its light and dark values. Kept here so that changing a colour takes an
 * edit to this list in the same PR.
 */
const REFERENCE: [role: string, token: string, light: string, dark: string][] = [
  ['Brand ground (welcome, empty states, store art)', '--brand-ground', '#2b3bff', '#1824bf'],
  ['Text on brand ground', '--brand-text', '#ffffff', '#ffffff'],
  ['Muted text on brand ground', '--brand-muted', '#e3e6ff', '#e3e6ff'],
  ['Highlighter (key word, fit score, current step)', '--highlighter', '#ffe45c', '#ffe45c'],
  ['Text on highlighter', '--on-highlighter', '#0e0f1a', '#0e0f1a'],
  ['Brand call-to-action button', '--brand-cta', '#ffffff', '#ffffff'],
  ['Text on brand call-to-action', '--on-brand-cta', '#0e0f1a', '#0e0f1a'],
  ['A field on the brand ground', '--brand-field', '#ffffff', '#2f3ac5'],
  ['Words in that field', '--on-brand-field', '#0e0f1a', '#ffffff'],
  ['That field’s name, shown in it while empty', '--on-brand-field-muted', '#5b5f7a', '#e3e6ff'],
  ['That field’s edge', '--brand-field-edge', '#ffffff', '#e3e6ff'],
  ['Panel / working surface', '--panel', '#ffffff', '#171a2b'],
  ['Panel text', '--panel-text', '#0e0f1a', '#f3f5ff'],
  ['Panel muted text', '--panel-muted', '#5b5f7a', '#a9b0d6'],
  ['Panel dividers', '--panel-divider', '#eef0f6', '#262a42'],
  ['Control borders', '--control-border', '#e3e5f0', '#343954'],
  ['Primary button', '--primary', '#2b3bff', '#5663ff'],
  ['Text on primary button', '--on-primary', '#ffffff', '#ffffff'],
  ['Done state fill', '--done', '#2b3bff', '#5663ff'],
  ['Icon / text on done fill', '--on-done', '#ffffff', '#ffffff'],
  ['Current step ring', '--current-ring', '#0e0f1a', '#f3f5ff'],
  ['Accent text and icons in panels', '--accent', '#2b3bff', '#8ea0ff'],
  ['Skeletons and quiet fills', '--upcoming-segment', '#e8eaf3', '#2a2f4a'],
  ['Upcoming step ring', '--upcoming-ring', '#c9ccdc', '#4a5070'],
  ['Status text', '--status-text', '#2b2e45', '#daddf5'],
  ['Timestamps', '--timestamp', '#6a6e88', '#a9b0d6'],
  ["Attention card ('one for you')", '--attention', '#fff8d6', '#392c06'],
  ['Attention card border', '--attention-border', '#f2dc6a', '#f2dc6a'],
  ['Attention card lines', '--attention-rule', '#f2dc6a', '#5d4d15'],
  ['Attention card title', '--attention-title', '#5c4a00', '#ffe45c'],
  ['Attention card caption', '--attention-caption', '#5c5338', '#d9d1a8'],
  ['Mark caret and bottom field', '--mark-caret', '#0e0f1a', '#0e0f1a'],
  ['Mark field', '--mark-field', '#ffffff', '#ffffff'],
  ['Mark fill and top field', '--mark-fill', '#ffe45c', '#ffe45c'],
  ['App icon / logo tile', '--logo-tile', '#2b3bff', '#1824bf'],
  ['Stop / destructive', '--stop', '#e5484d', '#e5484d'],
];

describe('tokens.css', () => {
  it('matches every colour in the design reference, in both themes', () => {
    for (const [role, token, lightHex, darkHex] of REFERENCE) {
      expect(light.get(token), `${token} (${role}) in light`).toBe(lightHex);
      expect(dark.get(token), `${token} (${role}) in dark`).toBe(darkHex);
    }
  });

  it('declares each token once per theme', () => {
    for (const declared of [tokens.light, tokens.dark]) {
      const names = declared.map(([name]) => name);
      expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    }
  });

  it('only overrides tokens in dark that exist in light', () => {
    expect(tokens.dark.map(([name]) => name).filter((name) => !light.has(name))).toEqual([]);
  });

  it('puts back light’s value of every token dark changes, where dark holds light paper', () => {
    // DESIGN 5.1: a letter being written is white in both themes, as it prints.
    const names = (declared: typeof tokens.paper) => declared.map(([name]) => name).sort();
    expect(names(tokens.paper)).toEqual(names(tokens.dark));
    for (const [name, value] of tokens.paper) expect(value, name).toBe(light.get(name));
  });

  it('points at font files that exist', () => {
    const fonts = read('fonts.css');
    const files = [...fonts.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1] ?? '');
    expect(files).toHaveLength(6);
    for (const file of files) expect(existsSync(resolve(here, file)), file).toBe(true);
  });

  it('covers Latin Extended and Vietnamese letters in both families, so no name switches font', () => {
    const faces = [
      ...read('fonts.css').matchAll(/font-family: '([^']+)';[\s\S]*?unicode-range:([^;]+);/g),
    ];
    const covers = (range: string, code: number) =>
      range.split(',').some((part) => {
        const [start = '', end = start] = part.trim().replace('U+', '').split('-');
        return code >= parseInt(start, 16) && code <= parseInt(end, 16);
      });
    for (const family of ['fillfree display', 'fillfree text']) {
      const ranges = faces.filter((face) => face[1] === family).map((face) => face[2] ?? '');
      for (const letter of 'ŁśőžčĞạễ') {
        const code = letter.codePointAt(0) ?? 0;
        expect(
          ranges.some((range) => covers(range, code)),
          `${family} has ${letter}`,
        ).toBe(true);
      }
    }
  });
});

/** WCAG 2.2 AA: 4.5:1 for text (1.4.3), 3:1 for the parts of controls and graphics that carry meaning (1.4.11). */
const TEXT = 4.5;
const NON_TEXT = 3;

/** Every pairing DESIGN.md section 5.1 uses: [foreground, background, minimum]. */
const PAIRS: [string, string, number][] = [
  ['--brand-text', '--brand-ground', TEXT],
  ['--brand-muted', '--brand-ground', TEXT],
  ['--brand-tag', '--brand-ground', TEXT],
  ['--highlighter', '--brand-ground', TEXT],
  ['--on-highlighter', '--highlighter', TEXT],
  ['--on-brand-cta', '--brand-cta', TEXT],
  ['--on-brand-field', '--brand-field', TEXT],
  ['--on-brand-field-muted', '--brand-field', TEXT],
  ['--brand-field-edge', '--brand-ground', NON_TEXT],
  ['--brand-field-edge', '--head-ground', NON_TEXT],
  ['--on-chatgpt-button', '--chatgpt-button', TEXT],
  ['--focus-on-brand', '--brand-ground', NON_TEXT],
  ['--brand-text', '--head-ground', TEXT],
  ['--brand-muted', '--head-ground', TEXT],
  ['--highlighter', '--head-ground', TEXT],
  ['--focus-on-brand', '--head-ground', NON_TEXT],
  ...['--panel', '--canvas', '--row-hover'].flatMap((ground): [string, string, number][] => [
    ['--panel-text', ground, TEXT],
    ['--panel-muted', ground, TEXT],
    ['--status-text', ground, TEXT],
    ['--timestamp', ground, TEXT],
    ['--accent', ground, TEXT],
    ['--error-text', ground, TEXT],
    ['--destructive', ground, TEXT],
    ['--input-border', ground, NON_TEXT],
    ['--focus', ground, NON_TEXT],
    ['--done', ground, NON_TEXT],
    // The main button and a picked answer, by their fill alone.
    ['--primary', ground, NON_TEXT],
    ['--current-ring', ground, NON_TEXT],
    ['--stop', ground, NON_TEXT],
  ]),
  ['--on-primary', '--primary', TEXT],
  ['--on-destructive', '--destructive', TEXT],
  ['--on-accent', '--accent', TEXT],
  // A company's initials on its tile in the feed.
  ['--accent', '--upcoming-segment', TEXT],
  ['--on-agent-mark', '--agent-mark', TEXT],
  ['--on-agent-mark-dark-page', '--agent-mark-dark-page', TEXT],
  ['--on-done', '--done', NON_TEXT],
  // Attention's words where they're off the card too: a tag, a flag.
  ['--attention-title', '--attention', TEXT],
  ['--attention-caption', '--attention', TEXT],
  // A menu, as the extensions menu drawn on “pin it” is one: its heading, its rows, what pins it,
  // and the ring on an item.
  ['--panel-muted', '--menu', TEXT],
  ['--panel-text', '--menu', TEXT],
  ['--accent', '--menu', NON_TEXT],
  ['--primary', '--menu', NON_TEXT],
  ['--focus', '--menu', NON_TEXT],
  // The item under the pointer or keys: its words, a chosen option's check, and its ring.
  ['--panel-text', '--menu-hover', TEXT],
  ['--accent', '--menu-hover', NON_TEXT],
  ['--focus', '--menu-hover', NON_TEXT],
  ['--panel', '--panel-text', TEXT],
  // A pill or a chip to press: its words, the number in its ring, and its edge.
  ['--panel-text', '--lifted', TEXT],
  ['--panel-muted', '--lifted', TEXT],
  ['--input-border', '--lifted', NON_TEXT],
  ['--focus-on-inverse', '--panel-text', NON_TEXT],
  ['--time-left', '--panel-text', NON_TEXT],
  // The practice run's made-up employer's page, and fillfree's marks on it.
  ['--site-text', '--site', TEXT],
  ['--site-label', '--site', TEXT],
  ['--site-muted', '--site', TEXT],
  ['--site', '--site-text', TEXT],
  ['--site-input-border', '--site', NON_TEXT],
  // A document's page, as it prints.
  ['--document-ink', '--document-paper', TEXT],
  // Someone's own paper in setup, before there's a name on it.
  ['--nobody-yet', '--document-paper', TEXT],
  // What paper lies on: the line over a made-up resume, and words, ways and a card straight on it.
  ['--panel-muted', '--desk', TEXT],
  ['--accent', '--desk', TEXT],
  ['--primary', '--desk', NON_TEXT],
  ...['--desk', '--wall', '--wall-light'].flatMap((ground): [string, string, number][] => [
    ['--panel-text', ground, TEXT],
    ['--muted-on-wall', ground, TEXT],
    ['--error-text', ground, TEXT],
    ['--focus', ground, NON_TEXT],
  ]),
  // What failed, and a no: the reason, its way on, and its code, last and quiet.
  ...['--trouble', '--calm'].flatMap((ground): [string, string, number][] => [
    ['--panel-text', ground, TEXT],
    ['--panel-muted', ground, TEXT],
    ['--error-text', ground, TEXT],
    ['--accent', ground, TEXT],
    ['--primary', ground, NON_TEXT],
    ['--focus', ground, NON_TEXT],
  ]),
  // The AI's words until they've been read.
  ['--on-coming', '--coming', TEXT],
  // The record on "you're set", in the brand fields' slab: its words, a done row's yellow disc, and
  // an empty ring for a row passed over.
  ['--brand-text', '--mark-caret', TEXT],
  ['--slab-muted', '--mark-caret', TEXT],
  ['--highlighter', '--mark-caret', NON_TEXT],
  ['--slab-ring', '--mark-caret', NON_TEXT],
];

/** fillfree's own marks on the practice form, which is light in both themes, and so are they. */
const ON_THE_SITE: [string, string, number][] = [
  ['--focus', '--site', NON_TEXT],
  ['--accent', '--site', NON_TEXT],
];

/** What sits straight on the card that needs the person: checked in light, and in dark on the card. */
const ON_THE_CARD: [string, string, number][] = [
  ...[
    '--panel-text',
    '--panel-muted',
    '--status-text',
    '--accent',
    '--error-text',
    '--destructive',
  ].map((words): [string, string, number] => [words, '--attention', TEXT]),
  ['--focus', '--attention', NON_TEXT],
  // A chip not tapped, a picked one and the main button, by their edge or their fill alone.
  ['--input-border', '--attention', NON_TEXT],
  ['--primary', '--attention', NON_TEXT],
];

/** Colours below 3:1 on purpose, and why that's allowed (DESIGN.md section 5.1, "Contrast"). */
const EXEMPT: Record<string, string> = {
  '--panel-divider': 'hairlines only separate sections',
  '--primary-veil':
    'a thin veil over the main button, checked with its words under hover and press',
  '--control-border': 'every pill button is named by its label',
  '--card-edge': 'a card is told apart by its fill and named by its title',
  '--brand-edge': 'a brand card is named by its title; its edge only marks it off the panel',
  '--attention-border': 'under 3:1 in light, where the card is known by its fill and its title',
  '--attention-rule': 'hairlines only separate the card’s rows and parts',
  '--upcoming-segment': 'a still skeleton, or a fill behind words that carry the meaning',
  '--upcoming-ring': 'every step says its state in words',
  '--panel-edge': 'panels are told apart by their fill',
  '--head-edge': 'a page’s head is told apart by its fill and its words',
  '--mark-edge': 'the edge round a company’s logo is decoration: its name is beside it',
  '--scrim': 'the dim layer behind a dialog is decoration',
  '--mark-caret': 'part of the logo and the decorative brand fields',
  '--mark-field': 'part of the logo',
  '--mark-fill': 'part of the logo and the decorative brand fields',
  '--logo-tile': 'part of the logo',
  '--app-icon-tile': 'the app icon, drawn as the browser shows it',
  '--app-icon-caret': 'the app icon, drawn as the browser shows it',
  '--pin-frame': 'a drawing of the browser round the page, its frame only',
  '--blank': 'a clean sheet is hidden from screen readers; words beside it say what lands there',
  '--blank-line': 'faint lines on that sheet, where its words will go',
  '--brand-line': 'a line on its way on the brand ground, said in words to screen readers',
  '--brand-line-coming': 'the fill of that line',
  ...Object.fromEntries(
    [
      '--fold-near',
      '--fold-far',
      '--fold-far-flown',
      '--fold-keel',
      '--fold-corner',
      '--fold-corner-far',
      '--fold-shadow',
    ].map((name) => [name, 'a side of the paper plane, a picture of what’s said beside it']),
  ),
};

const channel = (hex: string, index: number) => {
  const value = Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) =>
  0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

describe('contrast, WCAG 2.2 AA', () => {
  it('computes ratios the way WCAG does', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it.each([
    ['light', light, [...PAIRS, ...ON_THE_CARD, ...ON_THE_SITE]],
    ['dark', dark, PAIRS],
    ['dark, on the card that needs the person', card, [...PAIRS, ...ON_THE_CARD]],
  ])('passes for every pair in %s', (theme, values, pairs) => {
    for (const [foreground, background, minimum] of pairs) {
      const [fg, bg] = [values.get(foreground), values.get(background)];
      expect(fg, `${foreground} in ${theme}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(bg, `${background} in ${theme}`).toMatch(/^#[0-9a-f]{6}$/);
      const ratio = contrast(fg ?? '', bg ?? '');
      expect(
        ratio,
        `${foreground} on ${background} in ${theme}: ${ratio.toFixed(2)}:1, needs ${minimum}:1`,
      ).toBeGreaterThanOrEqual(minimum);
    }
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ])(
    'keeps a filled button’s words clear under its hover and press veils in %s',
    (theme, values) => {
      // Hover and press lay a veil of the button's own words over its fill (button.module.css), so
      // white words on a fill lose contrast as the veil lightens it. The main button's veil is
      // its own token, ink in dark, deepening it.
      const veiled = (fill: string, ink: string, share: number) =>
        `#${[0, 1, 2]
          .map((index) => {
            const [from, to] = [fill, ink].map((hex) =>
              Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16),
            );
            return Math.round((1 - share) * (from ?? 0) + share * (to ?? 0))
              .toString(16)
              .padStart(2, '0');
          })
          .join('')}`;
      const filled = [
        ['--on-primary', '--primary', '--primary-veil'],
        ['--on-destructive', '--destructive', '--on-destructive'],
        ['--on-brand-cta', '--brand-cta', '--on-brand-cta'],
        ['--on-chatgpt-button', '--chatgpt-button', '--on-chatgpt-button'],
      ] as const;
      for (const [words, fill, over] of filled) {
        for (const veil of ['--veil-hover', '--veil-press']) {
          const [ink, ground] = [values.get(words) ?? '', values.get(fill) ?? ''];
          const laid = values.get(over) ?? '';
          const ratio = contrast(ink, veiled(ground, laid, Number(values.get(veil))));
          expect(
            ratio,
            `${words} on ${fill} under ${veil} in ${theme}: ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(TEXT);
        }
      }
    },
  );

  it('in dark, the card that needs the person is gold, not olive or the panel’s navy', () => {
    // Yellow brought straight down to the dark theme's lightness is olive; its hue moved toward
    // orange by a few degrees, it stays gold (DESIGN 5.1).
    const hue = (hex: string) => {
      const [red = 0, green = 0, blue = 0] = [0, 1, 2].map((index) =>
        Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16),
      );
      expect(red, hex).toBeGreaterThanOrEqual(green);
      expect(green, hex).toBeGreaterThan(blue);
      return (60 * (green - blue)) / (red - blue);
    };
    const ground = hue(dark.get('--attention') ?? '');
    expect(ground).toBeGreaterThan(40);
    expect(ground).toBeLessThan(47);
    // A pill or a chip to press is lighter than the card, and a box to type in is the card's own
    // ground: darker, each read as a hole.
    expect(luminance(card.get('--lifted') ?? '')).toBeGreaterThan(
      luminance(card.get('--attention') ?? ''),
    );
    expect(card.get('--panel')).toBe(card.get('--attention'));
    // What the panel draws in navy, the card draws in its gold.
    for (const [name, value] of tokens.card) expect(hue(value), name).toBeGreaterThan(40);
    expect(
      contrast(dark.get('--attention-border') ?? '', dark.get('--attention') ?? ''),
    ).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('draws a clean sheet apart from the panel in dark, and its lines apart from it', () => {
    // Decoration, so under 3:1. In light it's its shadow that parts it from the panel.
    const apart = (one: string, other: string, theme = dark) =>
      contrast(theme.get(one) ?? '', theme.get(other) ?? '');
    for (const ground of ['--panel', '--canvas']) {
      expect(apart('--blank', ground), ground).toBeGreaterThan(1.25);
    }
    expect(apart('--blank-line', '--blank')).toBeGreaterThan(1.4);
    expect(apart('--blank-line', '--blank', light)).toBeGreaterThan(1.15);
  });

  it('checks every colour token, or says why it is exempt', () => {
    const isColour = (value: string) =>
      /^(#[0-9a-f]{3,8}|transparent|(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\))$/i.test(
        value,
      );
    const colours = [...dark].filter(([, value]) => isColour(value)).map(([name]) => name);
    const checked = new Set([...PAIRS.flatMap(([fg, bg]) => [fg, bg]), ...Object.keys(EXEMPT)]);
    expect(colours.filter((name) => !checked.has(name))).toEqual([]);
    expect(Object.keys(EXEMPT).filter((name) => !light.has(name))).toEqual([]);
  });
});
