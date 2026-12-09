import { Resvg } from '@resvg/resvg-js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Every PNG size the manifests use: toolbar (16, 24, 32), then extension pages and stores. */
export const ICON_SIZES = [16, 24, 32, 48, 96, 128] as const;
export type IconSize = (typeof ICON_SIZES)[number];

/**
 * The drawing for each size (DESIGN.md section 3). Every size is redrawn on its own pixel grid, because a
 * straight scale-down blurs the caret; the 128px store icon is the 96px drawing inside its padding.
 */
const SOURCES: Record<IconSize, string> = {
  16: 'app-icon-16.svg',
  24: 'app-icon-24.svg',
  32: 'app-icon-32.svg',
  48: 'app-icon-48.svg',
  96: 'app-icon-96.svg',
  128: 'app-icon-96.svg',
};

/** The Chrome Web Store asks for 96px of artwork inside 16px of clear space on every side. */
const STORE_PADDING = 16;

function withStorePadding(svg: string, size: number): string {
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  const drawn = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1] ?? size);
  const scale = (size - 2 * STORE_PADDING) / drawn;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><g transform="translate(${STORE_PADDING} ${STORE_PADDING}) scale(${scale})">${inner}</g></svg>`;
}

/** The SVG the build rasterizes for one size. */
export async function iconSvg(brandDir: string, size: IconSize): Promise<string> {
  const svg = await readFile(join(brandDir, SOURCES[size]), 'utf8');
  return size === 128 ? withStorePadding(svg, size) : svg;
}

/** Rasterizes the brand SVGs into `outDir` as `icon-<size>.png`. Resolves with size to file path. */
export async function renderIcons(
  brandDir: string,
  outDir: string,
): Promise<Map<IconSize, string>> {
  await mkdir(outDir, { recursive: true });
  const files = new Map<IconSize, string>();
  for (const size of ICON_SIZES) {
    const svg = await iconSvg(brandDir, size);
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
    const file = join(outDir, `icon-${size}.png`);
    await writeFile(file, png);
    files.set(size, file);
  }
  return files;
}
