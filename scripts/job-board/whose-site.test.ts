import { describe, expect, it } from 'vitest';
import { countryOf, ownerOf } from './whose-site';

const page = (site: string, title: string) =>
  `<head><meta property="og:site_name" content="${site}"><title>${title}</title></head>`;

describe('whose a site is', () => {
  it.each([
    ['kelpline.example', page('Kelpline Ports', 'Night boats'), 'Kelpline Ports'],
    ['www.kelpline.example', page('', 'Night boats | Kelpline® Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Kelpline Ports: night boats'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Welcome; Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('Kelpline Ports → Night boats', ''), 'Kelpline Ports'],
    ['careers.kelpline.example', page('Careers', 'Kelpline Ports Careers'), 'Kelpline Ports'],
    // The name that's its address's goes before the one it has for itself.
    ['kelpline.example', page('Night Boats', 'Night Boats - Kelpline Ports'), 'Kelpline Ports'],
    // And the one that's all of it before one that only starts so, or is on many sites.
    ['kelpline.example', page('', 'Kelpline Ports by night | Kelpline'), 'Kelpline'],
    [
      'kelpline.example',
      page('', 'Kelpline Ports and Night Boats'),
      'Kelpline Ports and Night Boats',
    ],
    ['kelpline.example', page('', 'Kelpline takes you home by night'), 'Kelpline'],
    ['homeharbour.example', page('', 'Home | Homeharbour'), 'Homeharbour'],
    ['kelpline.example', page('Kelpline Ports Career Site', 'Jobs'), 'Kelpline Ports'],
    ['xn--fjrdvik-r1a.example', page('', 'Night boats | Fjørdvik'), 'Fjørdvik'],
    ['www.kelpline.or.jp', page('', 'Kelpline Ports'), 'Kelpline Ports'],
    // A name that's a number, and a title with nothing said beside the name.
    ['3600.example', page('', '3600 Ports | Night boats'), '3600 Ports'],
    ['kelpline.example', page('', 'Kelpline Ports |'), 'Kelpline Ports'],
    ['kelpline.example', page('', '– Kelpline Ports'), 'Kelpline Ports'],
  ])('is by the name its address has too: %s, %s', (host, front, owner) => {
    expect(ownerOf(host, front)).toBe(owner);
  });

  it('is else by the name it has for itself and in its title', () => {
    expect(ownerOf('klp.example', page('Kelp &amp; Line', 'Home - Kelp &amp; Line'))).toBe(
      'Kelp & Line',
    );
    expect(ownerOf('klp.example', page('Kelp &amp; Line', 'Night boats'))).toBe('Klp');
    expect(ownerOf('klp.example', page('', 'Kelp &amp; Line'))).toBe('Klp');
  });

  it('is never by the name of the system it’s on', () => {
    const [host, system] = ['kelpline.catsone.com', 'CATS'];
    expect(ownerOf(host, page(system, `Careers | ${system}`))).toBe('Kelpline');
    expect(ownerOf(host, page(system, `Kelpline Ports | ${system}`))).toBe('Kelpline Ports');
    expect(ownerOf('klp.catsone.com', page('Kelp &amp; Line', 'Jobs | Kelp &amp; Line'))).toBe(
      'Kelp & Line',
    );
    expect(ownerOf('kelpline.hire.trakstar.com', page('', 'Hire'))).toBe('Kelpline');
    expect(ownerOf('xn--fjrdvik-r1a.softgarden.io', page('', 'Jobs | Fjørdvik'))).toBe('Fjørdvik');
    expect(ownerOf('www.catsone.com', page(system, system))).toBe('Catsone');
    // The first part of another's address is a part of the company.
    expect(ownerOf('pellworth.kelpline.example', page('', 'Kelpline Ports'))).toBe(
      'Kelpline Ports',
    );
  });

  it('is else by its address, as where its pages have a name that’s nobody’s', () => {
    for (const nobody of ['Home', 'Careers', 'Startseite', 'My Site']) {
      expect(ownerOf('www.pike-and-harrow.example', page(nobody, nobody))).toBe('Pike And Harrow');
    }
    expect(ownerOf('pike.example', '')).toBe('Pike');
    expect(ownerOf('xn--fjrdvik-r1a.example', '')).toBe('Fjørdvik');
  });

  it('is told in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<title', '<meta ', 'content=', ' - ', '<']) {
      const page = broken.repeat(300_000 / broken.length);
      for (const front of [page, `<title>${page}</title>`]) ownerOf('klp.example', front);
    }
    expect(performance.now() - began).toBeLessThan(2000);
  });
});

describe('the country a site’s address ends in', () => {
  it.each([
    ['kelpline.se', 'SE'],
    ['www.kelpline.co.uk', 'GB'],
    ['careers.kelpline.com.au', 'AU'],
    ['kelpline.io', undefined],
    ['kelpline.co', undefined],
    ['kelpline.ml', undefined],
    ['kelpline.eu', undefined],
    ['kelpline.example', undefined],
    ['kelpline.zz', undefined],
  ])('is said by %s', (host, country) => {
    expect(countryOf(host)).toBe(country);
  });
});
