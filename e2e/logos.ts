import type { BrowserContext } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { employerKey, type LogoPack, logoPackFile, logoPackOf } from '../src/job-board/logo-packs';
import { companyAsked } from '../src/jobs/company-asked';
import { madeUpName } from './board-files';
import { LOGOS } from './fixtures';

/* The logos of made-up companies as they're hosted, each a simple shape drawn here. */

const SIZE = 88;
/** A tile's ground, and what's drawn on it. */
const DRAWN: Readonly<Record<string, readonly [ground: string, shape: string]>> = {
  'Northwind Freight': ['#0b3d3a', '<path d="M44 14 70 70 44 56 18 70Z" fill="#d9f26b"/>'],
  'Harbour Ferries': [
    '#ffffff',
    '<path d="M14 50h60l-10 20H24Z" fill="#c8321f"/><path d="M42 16v28H22Z" fill="#17324d"/>',
  ],
  'Brightwater Ports': [
    '#ffc629',
    '<circle cx="44" cy="44" r="24" fill="none" stroke="#1b1b1b" stroke-width="10"/>',
  ],
  'Saltmarsh Pilots': [
    '#ffffff',
    '<path d="M14 34q15-16 30 0t30 0M14 56q15-16 30 0t30 0" fill="none" stroke="#1f7a5c" stroke-width="9"/>',
  ],
  'Inkwell Maps': [
    '#5b2be0',
    '<path d="M44 14a22 22 0 0 1 22 22c0 16-22 38-22 38S22 52 22 36a22 22 0 0 1 22-22Z" fill="#fff"/><circle cx="44" cy="36" r="8" fill="#5b2be0"/>',
  ],
  'Larkspur Health': [
    '#ffffff',
    '<path d="M36 16h16v20h20v16H52v20H36V52H16V36h20Z" fill="#3b6cf0"/>',
  ],
};

/** Answers for the logos of the companies above, after so long, and gives the packs asked for. */
export async function hostLogos(context: BrowserContext, after = () => 0): Promise<string[]> {
  const asked: string[] = [];
  const packs = new Map<string, LogoPack>();
  for (const [company, [ground, shape]] of Object.entries(DRAWN)) {
    const drawn = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(SIZE)}" height="${String(SIZE)}"><rect width="100%" height="100%" fill="${ground}"/>${shape}</svg>`;
    const image = (await sharp(Buffer.from(drawn)).webp().toBuffer()).toString('base64');
    const name = companyAsked(company);
    const file = logoPackFile(logoPackOf(name));
    const of = { [employerKey('lever', madeUpName(company))]: 0 };
    packs.set(file, { ...packs.get(file), [name]: { images: [image], of } });
  }
  await context.route(LOGOS, async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    asked.push(file);
    await new Promise((go) => setTimeout(go, after()));
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      body: gzipSync(JSON.stringify(packs.get(file) ?? {})),
    });
  });
  return asked;
}
