import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { drawnText } from '../../documents/fonts';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import { A4, pagesOf, type Page } from '../../documents/pages';
import { plain, type Faces } from '../../documents/plain';
import { LINNEA } from '../../documents/resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from '../../documents/source-serif.fixture';
import type { FacesByTypeface } from '../../documents/templates';
import type { Typeface } from '../../documents/typefaces';
import { Profile } from '../../profiles/profile';
import '../../ui/tokens.css';
import { PagePreview } from './PagePreview';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

const pagesFor = (profile: Profile, faces: Faces = INTER_FOR_TESTS): readonly Page[] => {
  const { layout, flows } = plain(profile, faces);
  return pagesOf(layout, flows).pages;
};

const textsOf = (page: Page) => page.placed.flatMap((item) => (item.kind === 'text' ? [item] : []));

/** Each typeface's family in `document-fonts.css`. */
const FAMILY: Readonly<Record<Typeface, string>> = {
  inter: 'fillfree document',
  'source-serif': 'fillfree document serif',
};

/** Each typeface's faces, as the Documents page has them. */
const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

/** `page` drawn 600 pixels wide, once the faces its text needs have loaded. */
async function drawn(page: Page | undefined): Promise<SVGSVGElement> {
  if (page === undefined) throw new Error('no page');
  const host = document.createElement('div');
  host.style.width = '600px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(PagePreview, { page, faces: FACES, label: 'Page 1' }));
  });
  const text = textsOf(page)
    .map((item) => drawnText(item.run.face, item.text))
    .join('');
  await Promise.all(
    Object.values(FAMILY).flatMap((family) =>
      [400, 700].map((weight) => document.fonts.load(`${String(weight)} 10px "${family}"`, text)),
    ),
  );
  const svg = host.querySelector('svg');
  if (svg === null) throw new Error('no page drawn');
  return svg;
}

/** How far a run may start from where the PDF sets it, in points: rounding only. */
const START = 0.01;

/**
 * How much wider or narrower than the PDF's a run may be drawn, in points. The browsers shape text
 * with HarfBuzz and the PDF is shaped with fontkit, and they agree but for a few of Inter's
 * contextual forms: fontkit raises a plus before a phone number's digits and HarfBuzz doesn't,
 * which kerns "+46 70 123 45 67" 0.16 points narrower at 9.5. A browser also rounds a width to
 * 1/64. A space lost at a run's end, a weight or a kerning missed, or another font is far more.
 */
const WIDTH = 0.2;

/** The first family `element` is drawn in, as the browser has it. */
const familyOf = (element: Element) =>
  (getComputedStyle(element).fontFamily.split(',')[0] ?? '').replace(/["']/g, '').trim();

/** Each run drawn away from where the PDF sets it, or wider or narrower than it is there. */
function misplaced(svg: SVGSVGElement, page: Page): string[] {
  const placed = textsOf(page);
  return [...svg.querySelectorAll('text')].flatMap((element, at) => {
    const item = placed[at];
    if (item === undefined) return ['a run drawn that the PDF hasn’t'];
    const { x, y } = element.getStartPositionOfChar(0);
    const width = element.getComputedTextLength();
    const off =
      Math.abs(x - item.x) > START ||
      Math.abs(y - item.baseline) > START ||
      Math.abs(width - item.width) > WIDTH;
    const drawnAt = String([x, y, width]);
    return off
      ? [`${item.text}: ${drawnAt} for ${String([item.x, item.baseline, item.width])}`]
      : [];
  });
}

describe('a page drawn as it prints', () => {
  it.each([INTER_FOR_TESTS, SOURCE_SERIF_FOR_TESTS])(
    'draws each run of text in $typeface where the PDF sets it, as wide as it measures it',
    async (faces) => {
      for (const page of pagesFor(LINNEA, faces)) {
        const svg = await drawn(page);
        const texts = [...svg.querySelectorAll('text')];
        expect(new Set(texts.map(familyOf))).toEqual(new Set([FAMILY[faces.typeface]]));
        expect(texts.map((element) => element.textContent)).toEqual(
          textsOf(page).map((item) => item.text),
        );
        expect(misplaced(svg, page)).toEqual([]);
        root?.unmount();
        document.body.replaceChildren();
      }
    },
  );

  it('draws each run in its own face’s typeface and weight, on a page set in two', async () => {
    // Plain, with its bold in Source Serif 4: the name, headings and roles in the serif's bold.
    const faces = { ...INTER_FOR_TESTS, bold: SOURCE_SERIF_FOR_TESTS.bold };
    const [page] = pagesFor(LINNEA, faces);
    if (page === undefined) throw new Error('no page');
    const svg = await drawn(page);
    const drawnAs = (element: Element) => [familyOf(element), element.getAttribute('font-weight')];
    expect([...svg.querySelectorAll('text')].map(drawnAs)).toEqual(
      textsOf(page).map(({ run }) =>
        run.face === SOURCE_SERIF_FOR_TESTS.bold
          ? [FAMILY['source-serif'], '700']
          : [FAMILY.inter, '400'],
      ),
    );
    expect(misplaced(svg, page)).toEqual([]);
  });

  it('draws runs in other scripts where the PDF sets them too', async () => {
    const [page] = pagesFor(
      Profile.parse({
        ...LINNEA,
        contact: { ...LINNEA.contact, fullName: 'Łukasz Nguyễn Παπαδόπουλος' },
        headline: 'Лоцман и штурман, Ελλάδα και Việt Nam',
      }),
    );
    if (page === undefined) throw new Error('no page');
    expect(misplaced(await drawn(page), page)).toEqual([]);
  });

  it('draws a character the typeface lacks as the one the PDF draws for it', async () => {
    const [hyphen, narrow, figure, dot] = [0x2011, 0x202f, 0x2007, 0x25cf].map((code) =>
      String.fromCodePoint(code),
    );
    const headline = `Pilot${hyphen}in${hyphen}training ${dot} 24${narrow}000${figure}t`;
    const [page] = pagesFor(Profile.parse({ ...LINNEA, headline }));
    if (page === undefined) throw new Error('no page');
    const svg = await drawn(page);
    expect([...svg.querySelectorAll('text')].map((element) => element.textContent)).toContain(
      'Pilot-in-training \u2022 24\u00A0000\u00A0t',
    );
    expect(misplaced(svg, page)).toEqual([]);
  });

  it('draws a character the typeface has nothing for as the mark the PDF prints for it', async () => {
    const headline = 'Pilot ★ deck officer ✓';
    const [page] = pagesFor(Profile.parse({ ...LINNEA, headline }));
    if (page === undefined) throw new Error('no page');
    const run = textsOf(page).find((item) => item.text === headline);
    if (run === undefined) throw new Error('no headline');
    const svg = await drawn(page);
    const element = [...svg.querySelectorAll('text')].find((each) =>
      each.textContent.startsWith('Pilot'),
    );
    // Each stays in the text, for a screen reader, but isn't painted there in another font.
    expect(element?.textContent).toBe(headline);
    const unpainted = [...(element?.querySelectorAll('tspan') ?? [])].filter(
      (tspan) => getComputedStyle(tspan).fillOpacity === '0',
    );
    expect(unpainted.map((tspan) => tspan.textContent)).toEqual(['\u2605', '\u2713']);

    // Where the PDF sets each glyph: the run laid out whole, as fontkit lays it out for the PDF.
    const { font } = run.run.face.files[0] ?? {};
    if (font === undefined) throw new Error('no font');
    const scale = run.run.size / font.unitsPerEm;
    const { glyphs, positions } = font.layout(headline);
    const starts = positions.map(
      (_, at) =>
        run.x + positions.slice(0, at).reduce((sum, { xAdvance }) => sum + xAdvance, 0) * scale,
    );
    const markAt = glyphs.flatMap((glyph, at) => (glyph.id === 0 ? [at] : []));
    expect(markAt).toHaveLength(2);

    // Each mark is the font's own, drawn where the PDF prints it.
    const notdef = font.getGlyph(0);
    const box = svg.getBoundingClientRect();
    const points = box.width / page.paper.width;
    // Firefox gives an element's box to 1/60 of a pixel.
    const near = 1 / 60 / points;
    const marks = [...svg.querySelectorAll('path')];
    expect(marks.map((mark) => [mark.getAttribute('d'), mark.getAttribute('aria-hidden')])).toEqual(
      [
        [notdef.path.toSVG(), 'true'],
        [notdef.path.toSVG(), 'true'],
      ],
    );
    const off = marks.flatMap((mark, index) => {
      const drawnAt = mark.getBoundingClientRect();
      const left = (drawnAt.left - box.left) / points;
      const top = (drawnAt.top - box.top) / points;
      const x = (starts[markAt[index] ?? 0] ?? 0) + notdef.bbox.minX * scale;
      const y = run.baseline - notdef.bbox.maxY * scale;
      return Math.abs(left - x) > near || Math.abs(top - y) > near
        ? [`${String([left, top])} for ${String([x, y])}`]
        : [];
    });
    expect(off).toEqual([]);

    // The text after the first starts where the PDF sets it, and ends where the second is.
    const [star, tick] = markAt;
    const after = element?.getStartPositionOfChar('Pilot \u2605'.length).x ?? 0;
    const end = element?.getEndPositionOfChar(headline.length - 2).x ?? 0;
    expect(Math.abs(after - (starts[(star ?? 0) + 1] ?? 0))).toBeLessThan(START);
    expect(Math.abs(end - (starts[tick ?? 0] ?? 0))).toBeLessThan(WIDTH);
  });

  it('sets bold runs in bold, and draws a rule as a bar across the column', async () => {
    const [page] = pagesFor(LINNEA);
    const svg = await drawn(page);
    const weightOf = (text: string) =>
      [...svg.querySelectorAll('text')]
        .find((element) => element.textContent === text)
        ?.getAttribute('font-weight');
    expect([weightOf('Linnea Haverkamp'), weightOf('Harbour pilot and deck officer')]).toEqual([
      '700',
      '400',
    ]);
    const rules = (page?.placed ?? []).flatMap((item) => (item.kind === 'rule' ? [item] : []));
    const bars = [...svg.querySelectorAll('rect')].slice(1);
    expect(
      bars.map((bar) => ['x', 'y', 'width', 'height'].map((name) => bar.getAttribute(name))),
    ).toEqual(rules.map(({ x, y, width, thickness }) => [x, y, width, thickness].map(String)));
  });

  it('draws a run, the marks in it and a rule in their colours, in the dark theme too', async () => {
    document.documentElement.dataset['theme'] = 'dark';
    const name = 'Linnea \u2605';
    const page: Page = {
      paper: A4,
      placed: [
        { kind: 'rule', x: 0, y: 0, width: A4.width, thickness: 120, colour: '#1f3b57' },
        {
          kind: 'text',
          run: { text: name, face: INTER_FOR_TESTS.regular, size: 24, colour: '#ffffff' },
          text: name,
          x: 54,
          baseline: 70,
          width: 0,
        },
      ],
    };
    const svg = await drawn(page);
    const fill = (element: Element | null) =>
      element === null ? '' : getComputedStyle(element).fill;
    expect([
      fill(svg.querySelectorAll('rect')[1] ?? null),
      fill(svg.querySelector('text')),
      fill(svg.querySelector('path')),
    ]).toEqual(['rgb(31, 59, 87)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
  });

  it('draws white paper and black ink in the dark theme too', async () => {
    document.documentElement.dataset['theme'] = 'dark';
    const svg = await drawn(pagesFor(LINNEA)[0]);
    const fill = (element: Element | null) =>
      element === null ? '' : getComputedStyle(element).fill;
    expect([
      fill(svg.querySelector('rect')),
      fill(svg.querySelector('text')),
      fill(svg.querySelectorAll('rect')[1] ?? null),
    ]).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgb(0, 0, 0)']);
    expect([svg.getAttribute('role'), svg.getAttribute('aria-label')]).toEqual(['group', 'Page 1']);
  });
});
