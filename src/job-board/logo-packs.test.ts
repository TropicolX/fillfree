import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { companyAsked } from '../jobs/company-asked';
import { askLogos } from './hosted';
import {
  LOGO_PACKS,
  logoIn,
  logoOfJob,
  LogoPack,
  logoPackFile,
  logoPackOf,
  logosNamed,
} from './logo-packs';

const address = (image: string) => `data:image/webp;base64,${image}`;

describe('a company’s logo among those of its name', () => {
  const two = { images: ['A', 'B'], of: { 'lever:pilot': 0, 'careers:pilot.example': 1 } };

  it('is the one of the employer a job’s listed by, on whichever board that’s known', () => {
    expect(logoIn(two, ['careers:pilot.example'])).toBe(address('B'));
    expect(logoIn(two, ['remote-ok:7', 'lever:pilot'])).toBe(address('A'));
  });

  it('is none by the name alone, as another company can go by it', () => {
    expect(logoIn(two, ['ashby:pilot'])).toBeUndefined();
    expect(logoIn(two)).toBeUndefined();
    expect(logoIn({ images: ['A'], of: { 'lever:pilot': 2 } }, ['lever:pilot'])).toBeUndefined();
  });

  it('is found by any name a company can have', () => {
    const pack = LogoPack.parse({ kelpline: { images: ['A'], of: {} } });
    expect(logosNamed(pack, companyAsked('Kelpline B.V.'))?.images).toEqual(['A']);
    for (const name of ['Constructor', 'toString', 'Tidewater']) {
      expect(logosNamed(pack, companyAsked(name)), name).toBeUndefined();
    }
  });
});

it('is in one of the packs there are, whatever the name', () => {
  const packs = Array.from({ length: 200 }, (_, at) => logoPackOf(`kelpline ${String(at)}`));
  expect(Math.min(...packs)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...packs)).toBeLessThan(LOGO_PACKS);
  expect(new Set(packs).size).toBeGreaterThan(150);
  expect(logoPackFile(7)).toBe('1/7.json.gz');
});

it('is looked for by each of a job’s listings that says its employer', () => {
  const listed = [
    'lever|harbour/12',
    'careers|jobs.harbour.example/jobs/7',
    'startup-jobs|99',
    'page|https://harbour.example/jobs/7',
  ];
  expect(logoOfJob({ company: 'Harbour Ferries', listed })).toEqual({
    company: 'Harbour Ferries',
    employers: ['lever:harbour', 'careers:jobs.harbour.example'],
  });
});

it('is asked for by the number of its pack alone, with no cookies', async () => {
  const asked: [string, RequestInit | undefined][] = [];
  const send: typeof fetch = (input, init) => {
    asked.push([input as string, init]);
    return Promise.resolve(new Response(new Uint8Array(gzipSync('{"kelpline":{}}'))));
  };
  expect(await askLogos(send, logoPackFile(7))).toEqual({ kelpline: {} });
  expect(asked).toHaveLength(1);
  expect(asked[0]?.[0]).toBe('https://logos.fillfree.app/1/7.json.gz');
  expect(asked[0]?.[1]).toMatchObject({ credentials: 'omit' });
});
