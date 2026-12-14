import { describe, expect, it } from 'vitest';
import { BLACK, WHITE } from './colours';
import type { PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf } from './pages';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { TEMPLATE_IDS } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

/** WCAG 2.2's contrast of two colours written `#rrggbb`. */
function contrast(one: string, other: string) {
  const linear = (hex: string, at: number) => {
    const channel = Number.parseInt(hex.slice(1 + 2 * at, 3 + 2 * at), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) =>
    0.2126 * linear(hex, 0) + 0.7152 * linear(hex, 1) + 0.0722 * linear(hex, 2);
  const [high = 0, low = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

/** What's under a word: the last band, shade or rule drawn across its middle, or the paper. */
function groundOf(text: PlacedText, drawnBefore: readonly PlacedRule[]) {
  const [x, y] = [text.x + text.width / 2, text.baseline - text.run.size / 3];
  const under = drawnBefore.findLast(
    (fill) =>
      fill.x <= x && x <= fill.x + fill.width && fill.y <= y && y <= fill.y + fill.thickness,
  );
  return under?.colour ?? WHITE;
}

it('measures contrast the way WCAG does', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
});

const HEADINGS = [
  'Summary',
  'Experience',
  'Education',
  'Skills',
  'Projects',
  'Certificates',
  'Languages',
];

describe.each(TEMPLATE_IDS.map((id) => [TEMPLATES[id].name, TEMPLATES[id]] as const))(
  'a resume set in %s',
  (_, template) => {
    it('marks the name and each section’s heading for what they are, and nothing else', () => {
      const { flows } = template.set(LINNEA, FACES);
      const roles = Object.values(flows).flatMap((blocks) =>
        blocks.flatMap((block) =>
          block.kind === 'paragraph' && block.role !== undefined
            ? [[block.role, block.runs.map(({ text }) => text).join('')]]
            : [],
        ),
      );
      expect(roles.map(([role, text = '']) => [role, text.toLowerCase()])).toEqual([
        ['name', 'linnea haverkamp'],
        ...HEADINGS.map((heading) => ['heading', heading.toLowerCase()]),
      ]);
    });

    // The pages as they print and as the Documents page draws them (SPEC section 5): every word at
    // 4.5:1 against what's under it, the bar for small text, large or not.
    it('sets every word at 4.5:1 or more against what’s under it', () => {
      const { layout, flows } = template.set(LINNEA, FACES);
      const found = pagesOf(layout, flows).pages.flatMap(({ placed }) =>
        placed.flatMap((item, at) => {
          if (item.kind !== 'text' || item.text.trim() === '') return [];
          const fills = placed.slice(0, at).filter((drawn) => drawn.kind === 'rule');
          const [ink, ground] = [item.run.colour ?? BLACK, groundOf(item, fills)];
          return [{ ink, ground, ratio: contrast(ink, ground) }];
        }),
      );
      expect(found.length).toBeGreaterThan(50);
      const pairs = new Set(found.map(({ ink, ground }) => `${ink} on ${ground}`));
      expect(
        found.filter(({ ratio }) => ratio < 4.5).map(({ ink, ground }) => `${ink} on ${ground}`),
        [...pairs].join(', '),
      ).toEqual([]);
    });
  },
);
