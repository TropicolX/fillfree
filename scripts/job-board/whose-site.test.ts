import { describe, expect, it } from 'vitest';
import { READ_AS_ANY } from './sites';
import { countryOf, nobodysOn, ownerOf } from './whose-site';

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
    ['kelpline.example', page('', 'Kelpline Ports｜Night boats'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Welcome：Kelpline Ports'), 'Kelpline Ports'],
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
    // After what says it's for jobs, in one of a few languages.
    ['kelpline.example', page('', 'Careers at Kelpline Ports'), 'Kelpline Ports'],
    [
      'kelpline.example',
      page('', 'Our Job Opportunities with the Kelpline Ports'),
      'Kelpline Ports',
    ],
    ['kelpline.example', page('', 'Jobs @ Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Offene Stellen bei Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Karriere bei der Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Empleos en Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Lediga jobb hos Kelpline Ports'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Kelpline Ports Career Opportunities'), 'Kelpline Ports'],
    ['kelpline.example', page('', 'Kelpline Ports Karriereportal'), 'Kelpline Ports'],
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

  it.each([
    ['kelpline', '<footer>© 2027 Kelp Line AB</footer>', 'Kelp Line'],
    ['kelpline', 'Sail with Kelp &amp; Line', 'Kelp & Line'],
    ['kelpline', 'Sail with Kelp-Line', 'Kelp-Line'],
    ['kelpline', 'Sail with KelpLine.', 'KelpLine'],
    ['kelplines', '<b>Kelp</b> Line’s boats', 'Kelp Line’s'],
    ['kelpline', '<h1><span class="big">K</span>elp<STRONG>Line</STRONG></h1>', 'KelpLine'],
    ['kelpline', '<em>K</em><font>e</font><i>l</i><b>p</b>Line', 'KelpLine'],
    ['kelpline', '<h1>Kelp<br>Line</h1>', 'Kelp Line'],
    ['fohrhafen', 'In F&ouml;hrhafen', 'Föhrhafen'],
    // The way it's written the most, or first.
    ['kelpline', 'KELP LINE: Kelp Line sails. Kelp Line sings.', 'Kelp Line'],
    ['kelpline', 'KELP LINE: Kelp Line sails.', 'KELP LINE'],
    // One with few letters is only told by its capitals, with nothing between.
    ['klp', 'Sail with KLP', 'KLP'],
    ['klp', 'Sail with KLp', 'Klp'],
    ['klp', 'Sail with K LP or K&amp;LP', 'Klp'],
    ['kelp', 'Sail with KeLP', 'KeLP'],
    // Not where it's an address, another word's part or not seen, nor all in small letters.
    ['kelpline', 'www.KelpLine, KelpLine.example, KelpLine@tide.example', 'Kelpline'],
    ['kelpline', 'tide.example/KelpLine, @KelpLine, a-KelpLine, tide_KelpLine', 'Kelpline'],
    ['kelpline', 'KelpLines, KelpLine_2, KelpLine/tide, KelpLine-tide', 'Kelpline'],
    ['kelpline', 'ÉKelpLine', 'Kelpline'],
    ['kelpline', 'KelpLinées', 'Kelpline'],
    ['kelpline', '<script>KelpLine</script><!-- KelpLine -->', 'Kelpline'],
    ['kelpline', 'Our kelp line', 'Kelpline'],
  ])('is else its address’s as its page writes it: %s, %s', (name, words, owner) => {
    expect(ownerOf(`${name}.example`, `<title>Night boats</title><p>${words}</p>`)).toBe(owner);
  });

  it('is its address’s own where that’s no letters a text can be searched for', () => {
    expect(ownerOf('xn--j6w.example', '<p>Night – boats</p>')).toBe('港');
    expect(ownerOf('k.example', '<p>Dock K</p>')).toBe('K');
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

  it.each(READ_AS_ANY)('is never by the name of one that’s read as any site is: %s', (system) => {
    const said = system.split('.')[0]?.replaceAll('-', ' ').toUpperCase() ?? '';
    const front = page(said, `Jobs | ${said}`);
    expect(ownerOf(`kelpline.${system}`, front)).toBe('Kelpline');
  });

  it.each([
    ['jobs.kelpline.bizneo.cloud', 'Kelpline'],
    ['vagas.kelpline.bizneo.cloud', 'Kelpline'],
    ['trabajo.kelp-line.bizneo.cloud', 'Kelp Line'],
    ['kelpline.careers.ats.bizneo.cloud', 'Kelpline'],
    ['www.careers.kelpline.careers.flair.hr', 'Kelpline'],
    ['kelpline.recruiting.mindkey-app.com', 'Kelpline'],
    ['recruiting.kelpline.mindkey-app.com', 'Kelpline'],
    ['emplois.kelpline.gestmax.fr', 'Kelpline'],
    ['kelpline.jobs.hr.cloud.sap', 'Kelpline'],
    ['careers-kelpline.jobs.hr.cloud.sap', 'Kelpline'],
    // A word for jobs is a part of the name where it isn't all of the part, or there's no other.
    ['jobsatsea.varbi.com', 'Jobsatsea'],
    ['jobs.varbi.com', 'Varbi'],
    ['varbi.com', 'Varbi'],
  ])('is by the part of its address that’s a name: %s', (host, owner) => {
    expect(ownerOf(host, page('', 'Night boats'))).toBe(owner);
  });

  it.each([
    // Beside what the system calls each site on it.
    ['Careers site | Kelp &amp; Line', 'Kelp & Line'],
    ['Kelp &amp; Line - Careers website', 'Kelp & Line'],
    ['Karriärsida - Kelp &amp; Line', 'Kelp & Line'],
    ['Kelp &amp; Line - Site d’offres d’emploi', 'Kelp & Line'],
    ['Kelp &amp; Line - Site d&#39;offres d&#39;emploi', 'Kelp & Line'],
    ['Kelp &amp; Line OG - Stellenportal', 'Kelp & Line OG'],
    // Or with a word for its jobs.
    ['Lediga jobb hos Kelp &amp; Line', 'Kelp & Line'],
    ['Karriere bei Kelp &amp; Line', 'Kelp & Line'],
    ['Karriere bei der Kelp &amp; Line GmbH', 'Kelp & Line GmbH'],
    ['Careers at Kelp &amp; Line', 'Kelp & Line'],
    ['Jobs @ Kelp &amp; Line', 'Kelp & Line'],
    ['Kelp &amp; Line Career Opportunities | Night boats', 'Kelp & Line'],
    ['Kelp &amp; Line Career Site', 'Kelp & Line'],
    ['Kelp &amp; Line Karriereportal', 'Kelp & Line'],
    // Not where that's nobody, the system itself, or could be either of two.
    ['Lediga jobb hos oss', 'KLP'],
    ['Open Jobs', 'KLP'],
    ['Current Career Opportunities', 'KLP'],
    ['Night Jobs | Kelp &amp; Line', 'KLP'],
    ['Start a career with purpose', 'KLP'],
    ['Welcome to our Career Site', 'KLP'],
    ['Offene Stellen - Stellenportal', 'KLP'],
    ['Jobs at a line that sails by night', 'KLP'],
    ['Onze vacatures | Night boats', 'KLP'],
    ['Careers site', 'KLP'],
    ['Careers site | Talexio', 'KLP'],
    ['Careers site | Kelp &amp; Line | Night boats', 'KLP'],
    ['Kelp &amp; Line | Night boats', 'KLP'],
  ])('is on a system the one its title says the jobs are of: %s', (title, owner) => {
    expect(ownerOf('klp.talexio.com', `${page('', title)}<p>Sail with KLP`)).toBe(owner);
  });

  it('is by its address before that where it’s long enough to tell, and the page writes it', () => {
    for (const title of ['Career Site | Login', 'Night Career Opportunities']) {
      const front = page('', title);
      expect(ownerOf('kelpline.csod.com', `${front}<p>Sail with Kelp Line`)).toBe('Kelp Line');
    }
    // Where the page doesn't, the name in the address may be an old one.
    const title = page('', 'Career Site | Tidewater');
    expect(ownerOf('kelpline.csod.com', `${title}<p>Sail with us`)).toBe('Tidewater');
  });

  it('is only on a system the one its title says the jobs are of', () => {
    const title = page('', 'Lediga jobb hos Kelp &amp; Line');
    expect(ownerOf('klp.example', title)).toBe('Klp');
  });

  it.each([
    ['kelpline-karriere.dvinci-hr.com', 'Night boats', 'Kelp Line'],
    ['kelpline-recrute.talent-soft.com', 'Kelpline Ports', 'Kelpline Ports'],
    ['careers-kelpline.careers.flair.hr', 'Night boats', 'Kelp Line'],
    ['bewerbung-tidewater.dvinci-hr.com', 'Night boats', 'Tidewater'],
    ['bewerbung-tidewater.dvinci-hr.com', 'Bewerbung | Tidewater Ports', 'Tidewater Ports'],
    ['karriere-kelpline.dvinci-hr.com', 'Karriere | Kelpline Ports', 'Kelpline Ports'],
    // All of it goes first where the page has it, as that can be the name, or its start.
    ['jobs-for-all.catsone.com', 'All | Jobs for All', 'Jobs for All'],
    ['job-harbour.dvinci-hr.com', 'Job Harbour Ports GmbH | Night boats', 'Job Harbour Ports GmbH'],
    ['career-harbour.dvinci-hr.com', 'Harbour Login | Career Harbour', 'Career Harbour'],
    ['all-hands-jobs.catsone.com', 'Night boats', 'All Hands Jobs'],
    // On its own domain it's a part of the name.
    ['tidewater-jobs.example', 'Night boats', 'Tidewater Jobs'],
  ])('is by a system’s address without its word for jobs: %s', (host, title, owner) => {
    const front = `${page('', title)}<p>Sail with Kelp Line, or All Hands Jobs`;
    expect(ownerOf(host, front)).toBe(owner);
  });

  it('is else by its address, as where its pages have a name that’s nobody’s', () => {
    for (const nobody of ['Home', 'Careers', 'Startseite', 'Karriere bei uns', 'ホーム']) {
      expect(ownerOf('www.pike-and-harrow.example', page(nobody, nobody))).toBe('Pike And Harrow');
    }
    expect(ownerOf('pike.example', '')).toBe('Pike');
    expect(ownerOf('xn--fjrdvik-r1a.example', '')).toBe('Fjørdvik');
  });

  it('is told in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<title', '<b ', '<meta ', 'content=', ' - ', '<']) {
      const page = broken.repeat(300_000 / broken.length);
      for (const front of [page, `<title>${page}</title>`]) ownerOf('klp.example', front);
    }
    expect(performance.now() - began).toBeLessThan(2000);
  });
});

describe('a name that’s nobody’s', () => {
  it.each([
    ...[
      'Home',
      'Homepage',
      'index',
      'Startseite',
      'WELCOME',
      'トップページ',
      'Blog',
      'My Website',
      'New site',
    ],
    ...['Site', 'admin', 'Administrator', 'Demo', 'TEST', ' Test ', 'My Career Site', 'Career'],
    ...[
      'Career Center',
      'Career Centre',
      'Careers Page',
      'Career Portal',
      'Job',
      'Jobs',
      'Vacancy',
      'Vacancies',
    ],
    ...['Bewerbung', 'Carrière', 'Carrières et recrutement', 'Karriere', 'Karriereseite'],
    ...['Karriereportal', 'Recrutement', 'Our team', 'Our Vacancies', 'Vacature', 'Vacatures'],
    ...[
      'Werken Bij',
      '採用情報',
      '採用サイト',
      'company',
      'Company Name',
      'My Company',
      'Our Company',
      'Your Company',
      'The company',
    ],
    ...['Employer', 'The Employer', 'Human Resources', 'Organisation', 'Organization Name'],
    ...['Bedrijfsnaam', 'Empresa', 'Entreprise', 'Muster', 'Musterfirma', 'Unternehmen'],
    '会社名などが入ります。',
  ])('is one for a page, or to be written over: %s', (name) => {
    expect(nobodysOn('kelpline.example')(name)).toBe(true);
  });

  it.each([
    ...[
      'Homeharbour',
      'Test Pilots',
      'Company of Pilots',
      'Night Blog',
      'Jobs at Sea',
      'Muster Bay',
    ],
    ...['Career Harbour', 'Kelpline Vacancies', 'Our Harbour', 'CATS', 'Kelpline', 'Site 7'],
  ])('isn’t one that only has such a word in it, or a system’s elsewhere: %s', (name) => {
    expect(nobodysOn('kelpline.example')(name)).toBe(false);
  });

  it('is the name of the system a site is on, or how that begins', () => {
    for (const [host, ...names] of [
      ['kelpline.catsone.nl', 'CATS', 'Catsone', 'cats one'],
      ['kelpline.ninjagig.com', 'Ninja Gig'],
      ['kelpline-karriere.dvinci-hr.com', 'd.vinci', 'Dvinci Hr'],
      ['kelpline.careercentre.net.nz', 'Careercentre'],
      ['www.kelpline.vercel.app', 'Vercel'],
      ['kelpline.jobs.hr.cloud.sap', 'Cloud'],
    ] as const) {
      for (const name of names) expect(nobodysOn(host)(name)).toBe(true);
    }
    // Its own site is the system's.
    for (const own of ['catsone.nl', 'www.catsone.nl', 'jobs.catsone.nl']) {
      expect(nobodysOn(own)('Catsone')).toBe(false);
    }
    // An employer's careers site isn't on a system.
    expect(nobodysOn('careers.kelpline.example')('Kelpline')).toBe(false);
    // With fewer letters it can be anyone's.
    for (const name of ['CAT', 'Cats at Sea', 'Kelpline', 'One']) {
      expect(nobodysOn('kelpline.catsone.nl')(name)).toBe(false);
    }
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
