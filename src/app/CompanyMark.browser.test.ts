import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../ui/tokens.css';
import '../ui/base.css';
import { type LogoOf, logoPackFile, logoPackOf } from '../job-board/logo-packs';
import { setLogSink } from '../lib/logger';
import { CompanyLogosFrom, hostedLogos } from './company-logos';
import { CompanyMark } from './CompanyMark';

/* A company's tile, over a made-up host of logos. */

/** The smallest WebP file there is, one clear pixel. */
const IMAGE = 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const address = (path: string) => `https://logos.fillfree.app/${path}`;
const zipped = (data: unknown) =>
  new Response(
    new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip')),
  );

/** A host that answers for each pack once it's told to. */
function host() {
  const asked: string[] = [];
  const waiting: ((answer: Response | Error) => void)[] = [];
  const send: typeof fetch = (input) => {
    asked.push(input as string);
    const { promise, resolve, reject } = Promise.withResolvers<Response>();
    waiting.push((answer) => {
      if (answer instanceof Error) reject(answer);
      else resolve(answer);
    });
    return promise;
  };
  /** Answers the one asked for longest ago. */
  const answer = (data: unknown) => waiting.shift()?.(data instanceof Error ? data : zipped(data));
  return { logos: hostedLogos(send), asked, answer };
}

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(logos: ReturnType<typeof hostedLogos>, ...marks: LogoOf[]) {
  root?.unmount();
  const place = document.createElement('div');
  document.body.replaceChildren(place);
  root = createRoot(place);
  const tiles = marks.map((of, key) => createElement(CompanyMark, { of, key }));
  const tree = createElement(CompanyLogosFrom.Provider, { value: logos }, tiles);
  flushSync(() => root?.render(tree));
  return [...place.children] as HTMLElement[];
}
/** What each tile shows: its logo, its initials, or nothing yet. */
const shown = (tiles: readonly HTMLElement[]) => tiles.map((tile) => tile.dataset['has']);
const cover = (tile: HTMLElement | undefined) =>
  tile && Number(getComputedStyle(tile, '::after').opacity);

const HARBOUR = { company: 'Harbour Ferries', employers: ['lever:harbour'] };
const TIDEWATER = { company: 'Tidewater', employers: ['lever:tidewater'] };
/** Two that share a pack. */
const CHARTS = { company: 'Kelpline Charts', employers: ['lever:charts'] };
const NETS = { company: 'Tidewater Nets', employers: ['ashby:nets'] };
const LOGOS = { 'harbour ferries': { images: [IMAGE], of: { 'lever:harbour': 0 } } };

describe('a company’s tile', () => {
  it('shows its logo once that’s come, and nothing before', async () => {
    const { logos, asked, answer } = host();
    const tiles = show(logos, HARBOUR);
    expect([shown(tiles), cover(tiles[0])]).toEqual([['nothing-yet'], 1]);
    expect(tiles[0]?.querySelector('img')).toBeNull();
    await expect.poll(() => asked).toEqual([address(logoPackFile(logoPackOf('harbour ferries')))]);
    answer(LOGOS);
    await expect.poll(() => shown(tiles)).toEqual(['logo']);
    const image = tiles[0]?.querySelector('img');
    expect(image?.getAttribute('src')).toBe(`data:image/webp;base64,${IMAGE}`);
    expect(image?.hasAttribute('data-awaited')).toBe(true);
    // The initials stay covered, as a logo can be see-through as it comes in, and it stays.
    await new Promise((done) => setTimeout(done, 1100));
    expect([shown(tiles), cover(tiles[0])]).toEqual([['logo'], 1]);
  });

  it('has it at once the next time, without asking again', async () => {
    const { logos, asked, answer } = host();
    const tiles = show(logos, HARBOUR);
    await expect.poll(() => asked).toHaveLength(1);
    answer(LOGOS);
    await expect.poll(() => shown(tiles)).toEqual(['logo']);
    const again = show(logos, HARBOUR);
    expect(shown(again)).toEqual(['logo']);
    expect(again[0]?.querySelector('img')?.hasAttribute('data-awaited')).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it('shows the initials where the company has none, or it isn’t plain whose it is', async () => {
    const { logos, asked, answer } = host();
    const tiles = show(logos, { ...HARBOUR, employers: ['ashby:harbour'] });
    await expect.poll(() => asked).toHaveLength(1);
    answer(LOGOS);
    await expect.poll(() => shown(tiles)).toEqual(['initials']);
    expect(tiles[0]?.textContent).toBe('HF');
    await expect.poll(() => cover(tiles[0])).toBe(0);
    const other = show(logos, TIDEWATER);
    await expect.poll(() => asked).toHaveLength(2);
    answer({});
    await expect.poll(() => shown(other)).toEqual(['initials']);
  });

  it('asks once for a company with several jobs, however its name is written', async () => {
    const { logos, asked, answer } = host();
    const tiles = show(logos, HARBOUR, { ...HARBOUR, company: 'Harbour Ferries Ltd' }, HARBOUR);
    await expect.poll(() => asked).toHaveLength(1);
    answer(LOGOS);
    await expect.poll(() => shown(tiles)).toEqual(['logo', 'logo', 'logo']);
    expect(asked).toHaveLength(1);
  });

  it('asks once for two companies in one pack', async () => {
    expect(logoPackOf('kelpline charts')).toBe(logoPackOf('tidewater nets'));
    const { logos, asked, answer } = host();
    const tiles = show(logos, CHARTS, NETS);
    await expect.poll(() => asked).toHaveLength(1);
    expect(shown(tiles)).toEqual(['nothing-yet', 'nothing-yet']);
    answer({ 'tidewater nets': { images: [IMAGE], of: { 'ashby:nets': 0 } } });
    await expect.poll(() => shown(tiles)).toEqual(['initials', 'logo']);
    // Nor again for the one it has none of.
    const again = show(logos, CHARTS, HARBOUR);
    expect(shown(again)).toEqual(['initials', 'nothing-yet']);
    await expect.poll(() => asked).toHaveLength(2);
    expect(asked[1]).toBe(address(logoPackFile(logoPackOf('harbour ferries'))));
  });

  it('shows the initials where its pack doesn’t come, and asks again the next time', async () => {
    const warned: string[] = [];
    const restore = setLogSink((level, message) => {
      if (level === 'warn') warned.push(message);
    });
    try {
      const { logos, asked, answer } = host();
      const tiles = show(logos, HARBOUR, TIDEWATER);
      await expect.poll(() => asked).toHaveLength(2);
      answer(new Error('offline'));
      answer(new Error('offline'));
      await expect.poll(() => shown(tiles)).toEqual(['initials', 'initials']);
      // Said once, however many packs a page was to have.
      expect(warned).toEqual(['Logos: a pack of them didn’t come']);
      const again = show(logos, HARBOUR);
      expect(shown(again)).toEqual(['initials']);
      await expect.poll(() => asked).toHaveLength(3);
      answer(LOGOS);
      await expect.poll(() => shown(again)).toEqual(['logo']);
      // And said again the next time they stop coming.
      const later = show(logos, { company: 'Inkwell Maps', employers: ['lever:maps'] });
      await expect.poll(() => asked).toHaveLength(4);
      answer(new Error('offline'));
      await expect.poll(() => shown(later)).toEqual(['initials']);
      expect(warned).toHaveLength(2);
    } finally {
      restore();
    }
  });

  it('shows the initials where a logo takes long, and the logo once it’s there', async () => {
    const { logos, asked, answer } = host();
    const tiles = show(logos, NETS);
    expect([shown(tiles), cover(tiles[0])]).toEqual([['nothing-yet'], 1]);
    await expect.poll(() => shown(tiles), { timeout: 3000 }).toEqual(['initials']);
    await expect.poll(() => cover(tiles[0])).toBe(0);
    // One of the same pack that comes later doesn't start waiting afresh, nor ask again.
    const again = show(logos, NETS, CHARTS);
    await expect.poll(() => shown(again)).toEqual(['initials', 'initials']);
    expect(asked).toHaveLength(1);
    answer({ 'tidewater nets': { images: [IMAGE], of: { 'ashby:nets': 0 } } });
    await expect.poll(() => shown(again)).toEqual(['logo', 'initials']);
    expect(again[0]?.querySelector('img')?.hasAttribute('data-awaited')).toBe(true);
  });

  it('shows the initials at once where the company’s name alone is known, and asks for nothing', async () => {
    const { logos, asked } = host();
    const tiles = show(logos, { company: 'Harbour Ferries' }, { ...HARBOUR, employers: [] });
    expect(shown(tiles)).toEqual(['initials', 'initials']);
    await new Promise((done) => setTimeout(done, 50));
    expect(asked).toEqual([]);
  });

  it('shows the initials at once where there’s nowhere to look', () => {
    const place = document.createElement('div');
    document.body.append(place);
    root = createRoot(place);
    flushSync(() => root?.render(createElement(CompanyMark, { of: HARBOUR })));
    expect(shown([...place.children] as HTMLElement[])).toEqual(['initials']);
  });
});
