import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardEmployer, BoardJob } from '../../src/job-board/job';
import {
  LOGO_PACKS,
  logoIn,
  LogoPack,
  logoPackFile,
  logoPackOf,
  logosNamed,
} from '../../src/job-board/logo-packs';
import { companyAsked } from '../../src/jobs/company-asked';
import { keyOf } from './collect';
import { writeFiles } from './files';
import { hiringIn } from './hiring';
import { writeEntries } from './kept-files';
import { writeHeld } from './known';
import { logoPacks, writeLogoPacks } from './logo-packs';
import { StockPictures } from './logo-stock';
import { systemOf } from './systems';

const NOW = Date.parse('2027-03-01T09:00:00Z');

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** An employer on a board with so many jobs, and its picture and where that was from. */
type On = readonly [board: string, name: string, company: string, jobs: number, ...Drawn];
type Drawn = readonly [image?: string, from?: string];

/**
 * Writes a folder's files with these employers' jobs, and the logos found of them. Those on a
 * careers site have one between them.
 */
function found(...all: On[]) {
  // One job on two boards is on the shelves once, so each employer's have a title of their own.
  const jobs = (count: number, title: string, id = ''): BoardJob[] =>
    Array.from({ length: count }, (_, at) => ({
      job: `${id}${String(at)}`,
      title: `Diver on the ${title}`,
      places: [],
      countries: ['SE'],
      regions: [],
      remote: false,
    }));
  const boards = all
    .filter(([board]) => board !== 'careers' && board !== 'himalayas')
    .map(([board, name, company, count]) => ({
      employer: { board, name, company } as BoardEmployer,
      count,
    }));
  // A folder has a board or it isn't one.
  const quiet = { employer: { board: 'lever', name: 'quiet', company: 'Quiet Harbour' }, count: 0 };
  const every = [...boards, quiet as (typeof boards)[number]];
  writeFileSync(join(folder, 'employers.json'), JSON.stringify(every.map((one) => one.employer)));
  writeHeld(
    folder,
    new Map(
      every.map(({ employer, count }) => [
        keyOf(employer),
        { readAt: NOW, jobs: jobs(count, keyOf(employer)) },
      ]),
    ),
  );
  const sites = Map.groupBy(
    all.filter(([board]) => board === 'careers'),
    ([, host]) => host,
  );
  const kept = [...sites].map(([host, its]) => {
    // On a host that many share, a page's address starts with whose it is.
    const [, whose] = host.split('/');
    const start = whose === undefined ? '' : `${whose}/onlineapp/`;
    const pages = its.flatMap(([, , company, count]) =>
      jobs(count, host, `${start}${company.replaceAll(' ', '-')}-`).map(
        (job) => [job.job, { said: '', company, readAt: NOW, job }] as const,
      ),
    );
    const read = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
    return [host, { ...read, jobs: Object.fromEntries(pages) }] as const;
  });
  const isOnSystem = ([host]: (typeof kept)[number]) => systemOf(host) !== undefined;
  writeEntries(join(folder, 'systems'), kept.filter(isOnSystem));
  writeEntries(
    join(folder, 'careers'),
    kept.filter((one) => !isOnSystem(one)),
  );
  writeFileSync(join(folder, 'himalayas.json'), JSON.stringify({ readAt: NOW, front: [] }));
  writeEntries(
    join(folder, 'himalayas-jobs'),
    all
      .filter(([board]) => board === 'himalayas')
      .flatMap(([, name, company, count]) =>
        jobs(count, 'line').map((job) => [`${name}/${job.job}`, { company, seenAt: NOW, job }]),
      ),
  );
  writeFiles(folder, NOW, { fewer: true });
  writeEntries(
    join(folder, 'logos', 'found'),
    all.map(([board, name, , , image, from = `https://${name}.example/icon.png`]) => [
      `${board}:${name}`,
      { triedAt: NOW, ...(image !== undefined && { logo: { image, rank: 5, from } }) },
    ]),
  );
}
const FILES = join('logos', 'files');
const hosted = (name: string) => readFileSync(join(folder, FILES, name));
/** The pack a company is in, as it's hosted. */
const packed = (company: string) =>
  JSON.parse(
    gunzipSync(hosted(logoPackFile(logoPackOf(companyAsked(company))))).toString(),
  ) as unknown;
/**
 * The picture a job shows of a company, by its employer on a board, as the extension finds it: in
 * the packs as they'd be written, as writing all 4,096 takes seconds on a slow disk.
 */
function shown(company: string, ...employers: string[]): string | undefined {
  const asked = companyAsked(company);
  const pack = logoPacks(folder, { fewer: true }).packs[logoPackOf(asked)];
  const its = logosNamed(LogoPack.parse(pack), asked);
  return its && logoIn(its, employers)?.replace('data:image/webp;base64,', '');
}

describe('the packs of a folder’s logos', () => {
  it('have each company’s, by its name and by its employer’s', () => {
    found(
      ['lever', 'harbour', 'Harbour Ferries AB', 3, 'A'],
      ['careers', 'jobs.tidewater.example', 'Tidewater', 1, 'B'],
      ['ashby', 'kelpline', 'Kelpline', 4],
    );
    expect(shown('Harbour Ferries', 'lever:harbour')).toBe('A');
    expect(shown('harbour ferries', 'lever:harbour')).toBe('A');
    expect(shown('Tidewater', 'careers:jobs.tidewater.example')).toBe('B');
    expect(shown('Kelpline', 'ashby:kelpline')).toBeUndefined();
  });

  it('are all written, with how they’re hosted, unless too many logos are gone', () => {
    const tidewater: On = ['lever', 'tidewater', 'Tidewater', 1, 'B'];
    found(['lever', 'harbour', 'Harbour Ferries', 3, 'A'], tidewater, [
      'ashby',
      'kelpline',
      'Kelpline',
      4,
    ]);
    expect(writeLogoPacks(folder, NOW)).toMatch(
      /^2 logos for 2 of 3 employers, with 50% of the jobs, in 4096 packs of 0\.\d kB on average$/,
    );
    expect(readdirSync(join(folder, FILES, '1'))).toHaveLength(LOGO_PACKS);
    const one = { images: ['A'], of: { 'lever:harbour': 0 } };
    expect(packed('Harbour Ferries')).toEqual({ 'harbour ferries': one });
    expect(packed('Kelpline')).toEqual({});
    expect(hosted('_headers').toString()).toContain('Access-Control-Allow-Origin: *');
    expect(hosted('robots.txt').toString()).toContain('Disallow: /');
    const said = { at: NOW, logos: 2 };
    expect(JSON.parse(hosted('index.json').toString())).toEqual(said);

    found(tidewater);
    expect(() => writeLogoPacks(folder, NOW + 1)).toThrow('There are 1 logos where there were 2');
    expect(packed('Harbour Ferries')).toEqual({ 'harbour ferries': one });
    expect(JSON.parse(hosted('index.json').toString())).toEqual(said);
  });

  it('are the same where the logos are', () => {
    const pack = logoPackOf('kelpline charts');
    expect(logoPackOf('tidewater nets')).toBe(pack);
    const made = (charts: number, nets: number) => {
      found(
        ['lever', 'charts', 'Kelpline Charts', charts, 'A'],
        ['ashby', 'nets', 'Tidewater Nets', nets, 'B'],
      );
      return JSON.stringify(logoPacks(folder).packs[pack]);
    };
    // Whoever has more jobs.
    expect(made(3, 4)).toBe(made(4, 3));
  });

  it('have each employer’s own, where several go by one name', () => {
    found(
      ['lever', 'pilot', 'Pilot', 1, 'A'],
      ['careers', 'pilot.example', 'Pilot', 1, 'B'],
      ['recruitee', 'pilot', 'Pilot GmbH', 1],
      ['himalayas', 'pilot', 'Pilot', 1, 'B'],
    );
    expect(logoPacks(folder)).toMatchObject({ logos: 2, shown: { length: 3 } });
    expect(shown('Pilot', 'lever:pilot')).toBe('A');
    expect(shown('Pilot', 'careers:pilot.example')).toBe('B');
    expect(shown('Pilot', 'himalayas:pilot')).toBe('B');
    expect(shown('Pilot', 'recruitee:pilot')).toBeUndefined();
  });

  it('take a careers site’s for the company it’s named for, and the few others of its group', () => {
    const group = 'jobs.harbour.example';
    const many = 'jobs.tidewater.example';
    const list = 'pilots.example';
    const alone = 'kpl.example';
    const same = 'jobs.saltmarsh.example';
    found(
      ['careers', group, 'Harbour Ferries', 1, 'A'],
      ['careers', group, 'Kelpline', 1, 'A'],
      ['careers', group, 'Nordhamn', 1, 'A'],
      ['careers', many, 'Tidewater', 1, 'B'],
      ['careers', many, 'Tidewater Ports', 1, 'B'],
      ['careers', many, 'Brightwater', 1, 'B'],
      ['careers', many, 'Inkwell Maps', 1, 'B'],
      ['careers', list, 'Studio Nord', 1, 'C'],
      ['careers', list, 'Quiet Harbour', 1, 'C'],
      ['careers', alone, 'Kelp & Line', 1, 'D'],
      ['careers', same, 'Saltmarsh Pilots', 1, 'E'],
      ['careers', same, 'Saltmarsh Pilots AB', 1, 'E'],
    );
    const its = (host: string, ...companies: string[]) =>
      companies.map((company) => shown(company, `careers:${host}`));
    expect(its(group, 'Harbour Ferries', 'Kelpline', 'Nordhamn')).toEqual(['A', 'A', 'A']);
    expect(its(many, 'Tidewater', 'Tidewater Ports')).toEqual(['B', 'B']);
    expect(its(many, 'Brightwater', 'Inkwell Maps')).toEqual([undefined, undefined]);
    // Other companies' jobs, though they're only two.
    expect(its(list, 'Studio Nord', 'Quiet Harbour')).toEqual([undefined, undefined]);
    expect(its(alone, 'Kelp & Line')).toEqual(['D']);
    // One company, written in two ways.
    expect(its(same, 'Saltmarsh Pilots', 'Saltmarsh Pilots AB')).toEqual(['E', 'E']);
  });

  it('take a job system’s site for the company its own part of the address is named for', () => {
    const group = 'northwind.applytojob.com';
    const list = 'pilots.applytojob.com';
    found(
      ['careers', group, 'Northwind Freight', 1, 'A'],
      ['careers', group, 'Kelpline', 1, 'A'],
      ['careers', list, 'Studio Nord', 1, 'B'],
      ['careers', list, 'Quiet Harbour', 1, 'B'],
    );
    expect(shown('Northwind Freight', `careers:${group}`)).toBe('A');
    expect(shown('Kelpline', `careers:${group}`)).toBe('A');
    expect(shown('Studio Nord', `careers:${list}`)).toBeUndefined();
  });

  describe('take the one of a site that districts share', () => {
    const HOST = 'www.applitrack.com';
    /** Which of those with jobs on one site show the logo that was found for the first name. */
    const haveIt = (owner: string, ...hiring: string[]) => {
      const site = `${HOST}/kelpwick`;
      found(...hiring.map((name): On => ['careers', site, name, 1]));
      const logo = { image: 'A', rank: 5, from: 'https://kelpwick.example/icon.png' };
      const kept = { triedAt: NOW, logo: { ...logo, company: owner } };
      writeEntries(join(folder, 'logos', 'found'), [[`careers:${site}`, kept]]);
      return hiring.filter((name) => shown(name, `careers:${HOST}`) === 'A');
    };
    const [OWNER, OTHER] = ['Kelpwick Schools', 'Pellworth Schools'];

    it('for the one it was found for alone', () => {
      expect(haveIt(OWNER, OWNER)).toEqual([OWNER]);
      expect(haveIt(OWNER, OTHER, OWNER)).toEqual([OWNER]);
      expect(haveIt(OWNER, OWNER, 'Kelpwick Catholic Schools')).toEqual([OWNER]);
    });

    it('for nobody once that one has no jobs', () => {
      expect(haveIt(OWNER, OTHER)).toEqual([]);
    });

    it('for its owner, whatever the site’s address is', () => {
      expect(haveIt(OTHER, OWNER, OTHER)).toEqual([OTHER]);
    });
  });

  describe('leave out a picture', () => {
    const maker = 'https://files.maker.example/icon.png';
    const NAMES = ['Harbour Ferries', 'Kelpline', 'Tidewater'];
    const three = (from?: string, names = NAMES): On[] =>
      names.map((company, at) => ['teamtailor', `made-up-${String(at)}`, company, 1, 'A', from]);
    const has = (at: number) => shown(NAMES[at] ?? '', `teamtailor:made-up-${String(at)}`);

    it('that three companies have from wherever, as their sites’ maker gave it', () => {
      for (const from of [maker, undefined]) {
        found(...three(from));
        expect([has(0), has(1), has(2)], from).toEqual([undefined, undefined, undefined]);
      }
    });

    it('that was one, though all but two of them have a logo of their own now', () => {
      found(...three(maker));
      const stock = new StockPictures(folder);
      const logo = { image: 'A', rank: 5, from: maker };
      const learned = stock.learnFrom(hiringIn(folder), () => logo);
      expect([...learned]).toEqual(['A']);
      expect(stock.learnFrom(hiringIn(folder), () => logo).size).toBe(0);
      stock.save();
      found(['teamtailor', 'made-up-0', 'Harbour Ferries', 1, 'B'], ...three(maker).slice(1));
      expect([has(0), has(1), has(2)]).toEqual(['B', undefined, undefined]);
    });

    it('as much where one of them has it on three boards', () => {
      const again = (company: string, at: number): On => [
        ...(['lever', `kelp-${String(at)}`, company, 1, 'A', maker] as const),
      ];
      found(...three(maker), ...['Kelpline', 'Kelpline GmbH'].map(again));
      expect([has(1), has(2)]).toEqual([undefined, undefined]);
    });

    it('but not where only two have it, though one has it twice', () => {
      found(...three(maker).slice(1), ['lever', 'kelpline', 'Kelpline BV', 1, 'A', maker]);
      expect([has(1), has(2)]).toEqual(['A', 'A']);
    });

    it('but not where at least half go by one name', () => {
      const more = (...names: string[]) =>
        names.map((name, at): On => ['lever', `kelp-${String(at)}`, name, 1, 'A', maker]);
      found(...three(maker), ...more('Kelpline Ports', 'Kelpline Air'));
      expect(has(2)).toBe('A');
      found(...three(maker), ...more('Kelpline Ports'));
      expect(has(2)).toBe('A');
      found(...three(maker), ...more('Kelpline Ports', 'Inkwell Maps'));
      expect([has(1), has(2)]).toEqual([undefined, undefined]);
    });

    it('but not where nearly all go by one word, as a company’s agents do', () => {
      const [ADA, YSTAD, BO] = ['Ada Pike - Kelpline Agent', 'Kelpline Ystad', 'Bo Lind, Kelpline'];
      const areShown = (...names: string[]) => {
        found(
          ...names.map((name, at): On => ['lever', `agent-${String(at)}`, name, 1, 'A', maker]),
        );
        return names.map((name, at) => shown(name, `lever:agent-${String(at)}`) === 'A');
      };
      expect(areShown(ADA, YSTAD, BO)).toEqual([true, true, true]);
      // One in five can go by another name, and no more, though one has the word twice.
      expect(areShown(ADA, YSTAD, BO, 'Föhr Kelpline', 'Inkwell Maps')).not.toContain(false);
      expect(areShown('Pike, Kelpline by Kelpline', YSTAD, BO, 'Inkwell Maps')).not.toContain(true);
    });

    it('as much where all they have in common is a word that says nothing', () => {
      const names = ['Harbour and Co Ferries', 'Kelpline and Tide', 'Pike and Harrow'];
      found(...three(maker, names));
      expect(shown(names[0] ?? '', 'teamtailor:made-up-0')).toBeUndefined();
    });

    it('but not where it’s from the website of one of them, whose the others are', () => {
      const [icon, other] = ['icon', 'other'].map(
        (name) => `https://www.tidewater.example/${name}`,
      );
      const [first, ...rest] = three(icon);
      found(...rest, [...(first?.slice(0, 5) ?? []), other] as unknown as On);
      expect([has(0), has(1)]).toEqual(['A', 'A']);
      // One that has it from elsewhere says it's no more theirs than anyone's.
      found(...rest, [...(first?.slice(0, 5) ?? []), maker] as unknown as On);
      expect([has(1), has(2)]).toEqual([undefined, undefined]);
    });

    it('but not where they’re all on one careers site', () => {
      const host = 'jobs.tidewater.example';
      found(...NAMES.map((name): On => ['careers', host, name, 1, 'A', maker]));
      expect(NAMES.map((name) => shown(name, `careers:${host}`))).toEqual(['A', 'A', 'A']);
    });
  });

  it('are none where more than a fifth of the logos are gone, unless that’s right', () => {
    const logos = (count: number) =>
      Array.from({ length: count }, (_, at): On => {
        const its = String(at);
        return ['lever', `made-up-${its}`, `Kelpline ${its}`, 1, `A${its}`];
      });
    mkdirSync(join(folder, FILES), { recursive: true });
    writeFileSync(join(folder, FILES, 'index.json'), JSON.stringify({ at: NOW, logos: 10 }));
    found(...logos(8));
    expect(logoPacks(folder).logos).toBe(8);
    found(...logos(7));
    expect(() => logoPacks(folder)).toThrow('There are 7 logos where there were 10');
    expect(logoPacks(folder, { fewer: true }).logos).toBe(7);
  });
});
