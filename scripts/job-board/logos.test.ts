import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardEmployer, BoardJob } from '../../src/job-board/job';
import { logoPackOf } from '../../src/job-board/logo-packs';
import { companyAsked } from '../../src/jobs/company-asked';
import { type Answer, type Asked, GIVEN_UP, OUT_OF_TIME, type Within } from './ask';
import { keyOf } from './collect';
import { writeFiles } from './files';
import { writeEntries } from './kept-files';
import { writeHeld } from './known';
import { addLeads, type Lead } from './leads';
import { logoPacks } from './logo-packs';
import { findLogos, laneOf, look, readLogos } from './logos';

/* Finding the logos of many employers. How each board's page is read is `logo-places.test.ts`'s. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-03-01T09:00:00Z');

/** What there is on the web, by address; there's nothing at any other. */
type Web = Readonly<Record<string, Answer>>;
const answered = (data: unknown, from?: string): Answer => ({
  kind: 'answered',
  data,
  ...(from !== undefined && { from }),
});
const failed = (why: string): Answer => ({ kind: 'failed', why });
/** A made-up icon of a size, in a colour that tells it from the others. */
const icon = async (fill: string, width = 180, height = width) =>
  answered(
    await sharp({ create: { width, height, channels: 3, background: '#fff' } })
      .composite([
        {
          input: Buffer.from(
            `<svg width="${String(width)}" height="${String(height)}"><ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="${fill}"/></svg>`,
          ),
        },
      ])
      .png()
      .toBuffer(),
  );
/** Which of some icons a logo was drawn from, by the colour in its middle. */
async function colourOf(image: string | undefined): Promise<string | undefined> {
  if (image === undefined) return undefined;
  const tile = sharp(Buffer.from(image, 'base64'));
  const { data, info } = await tile.raw().toBuffer({ resolveWithObject: true });
  const from = info.channels * (44 * info.width + 44);
  const [red = 0, green = 0, blue = 0] = data.subarray(from, from + 3);
  return red > blue && red > green ? 'red' : green > blue ? 'green' : 'blue';
}
const RED = await icon('#c21');
const GREEN = await icon('#1a4');
const BLUE = await icon('#13c');

/** An asker of a made-up web, and what it was asked. */
function asker(web: Web) {
  const asked: { address: string; what?: Asked; within?: Within; at: number }[] = [];
  const ask = async (address: string, what?: Asked, within?: Within) => {
    asked.push({
      address,
      ...(what && { what }),
      ...(within && { within }),
      at: performance.now(),
    });
    // As a real one does, it takes a while.
    await Promise.resolve();
    return web[address] ?? { kind: 'gone' as const };
  };
  return { ask, asked, addresses: () => asked.map(({ address }) => address) };
}

const northwind = (over: Partial<BoardEmployer> = {}): BoardEmployer => ({
  board: 'greenhouse',
  name: 'northwind',
  company: 'Northwind Freight',
  ...over,
});
const BOARD = 'https://job-boards.greenhouse.io/northwind';
const boardPage = (site: string | null, logo: string | null = null) =>
  answered(`"logo":${JSON.stringify({ href: site, url: logo })}`);
const SITE = 'https://northwind.example';
const front = (...icons: string[]) =>
  answered(icons.map((href) => `<link rel="apple-touch-icon" href="${href}">`).join(''));

/** Looks for an employer's logo on a made-up web. */
async function looked(web: Web, employer = northwind(), lead?: Lead, job?: string) {
  const { ask, asked, addresses } = asker(web);
  const { best, unanswered, isCutShort } = await look(employer, lead, ask, {
    ...(job !== undefined && { job }),
  });
  const colour = await colourOf(best?.image);
  return { colour, best, unanswered, isCutShort, asked, addresses: addresses() };
}

describe('looking for an employer’s logo', () => {
  it('goes from its board to its website, and stops at an icon that can’t be bettered', async () => {
    const web = {
      [BOARD]: boardPage(`${SITE}/about`, 'https://logos.example/wide'),
      [`${SITE}/`]: front('/icon.png'),
      [`${SITE}/icon.png`]: RED,
      'https://logos.example/wide': BLUE,
    };
    const { colour, best, addresses, asked, ...how } = await looked(web);
    expect(colour).toBe('red');
    expect(best).toMatchObject({ rank: 5, from: `${SITE}/icon.png` });
    expect(how).toEqual({ unanswered: false, isCutShort: false });
    expect(addresses).toEqual([BOARD, `${SITE}/robots.txt`, `${SITE}/`, `${SITE}/icon.png`]);
    expect(asked.map(({ what }) => what)).toEqual(['lead', 'file', 'page', 'image']);
    expect(asked.every(({ within }) => within?.once === true)).toBe(true);
  });

  it('asks the website its board leads to by the rules it has, and only that', async () => {
    const careers = `${SITE}/careers`;
    const web = {
      [BOARD]: answered('', careers),
      [`${SITE}/`]: front('/icon.png'),
      [`${SITE}/icon.png`]: RED,
      [careers]: failed('HTTP 403'),
    };
    const { colour, addresses, unanswered } = await looked(web);
    expect([colour, unanswered]).toEqual(['red', false]);
    expect(addresses).toEqual([BOARD, `${SITE}/robots.txt`, `${SITE}/`, `${SITE}/icon.png`]);
    const shut = { ...web, [`${SITE}/robots.txt`]: answered('User-agent: *\nDisallow: /') };
    expect((await looked(shut)).addresses).toEqual([BOARD, `${SITE}/robots.txt`]);
  });

  it('takes the logo it gave its board where its website has none as good', async () => {
    const web = {
      [BOARD]: boardPage(SITE, 'https://logos.example/wide'),
      [`${SITE}/`]: front('/icon.png'),
      [`${SITE}/icon.png`]: await icon('#c21', 24),
      'https://logos.example/wide': BLUE,
    };
    expect(await looked(web)).toMatchObject({ colour: 'blue', best: { rank: 5 } });
    const tiny = { ...web, 'https://logos.example/wide': await icon('#13c', 24) };
    expect(await looked(tiny)).toMatchObject({ colour: 'red', best: { rank: 1 } });
  });

  it('starts from what a feed said, and asks its board only where that gives nothing', async () => {
    const web = {
      'https://logos.example/fed': GREEN,
      [`${SITE}/`]: front('/icon.png'),
      [`${SITE}/icon.png`]: RED,
    };
    const fed = await looked(web, undefined, { logo: 'https://logos.example/fed', site: SITE });
    const there = ['https://logos.example/robots.txt', 'https://logos.example/fed'];
    expect([fed.colour, fed.addresses]).toEqual(['green', there]);
    const site = await looked(web, undefined, { site: `${SITE}/` });
    expect(site.colour).toBe('red');
    expect(site.addresses).not.toContain(BOARD);
    const gone = await looked({ [BOARD]: boardPage(null) }, undefined, { site: `${SITE}/` });
    expect(gone.addresses).toContain(BOARD);
    const poor = { ...web, 'https://logos.example/fed': await icon('#1a4', 24) };
    const small = await looked(poor, undefined, { logo: 'https://logos.example/fed' });
    expect([small.colour, small.addresses]).toEqual(['green', there]);
  });

  it('goes on from one that’s only better than none, to its board and to a tiny icon', async () => {
    const [long, given] = [await icon('#c21', 200, 30), 'https://logos.example/given'];
    const web = {
      [`${SITE}/`]: front('/icon.png'),
      [`${SITE}/icon.png`]: long,
      [BOARD]: boardPage(null, given),
    };
    const lead = { site: SITE };
    expect(await looked(web, undefined, lead)).toMatchObject({
      colour: 'red',
      best: { rank: 0.5 },
    });
    const board = await looked({ ...web, [given]: BLUE }, undefined, lead);
    expect(board).toMatchObject({ colour: 'blue', best: { rank: 5 } });
    const tiny = { ...web, [`${SITE}/favicon.ico`]: await icon('#1a4', 24) };
    expect(await looked(tiny, undefined, lead)).toMatchObject({
      colour: 'green',
      best: { rank: 1 },
    });
    // It takes the place of none that's better.
    const after = { ...tiny, [`${SITE}/icon.png`]: await icon('#c21', 24), [given]: long };
    expect((await looked(after)).colour).toBe('red');
  });

  it('takes the picture at the top of its website only after what it gave its board', async () => {
    const wide = await icon('#c21', 200, 100);
    const logo = 'https://logos.example/given';
    const web = {
      [`${SITE}/`]: answered('<img class="logo" src="/top.png">'),
      [`${SITE}/top.png`]: wide,
      [BOARD]: boardPage(SITE, logo),
    };
    for (const lead of [undefined, { site: SITE }]) {
      const only = await looked(web, undefined, lead);
      expect([only.colour, only.addresses.at(-1)]).toEqual(['red', `${SITE}/top.png`]);
      const given = await looked({ ...web, [logo]: BLUE }, undefined, lead);
      expect([given.colour, given.addresses.at(-1)]).toEqual(['blue', logo]);
      const alike = { ...web, [logo]: await icon('#1a4', 200, 100) };
      expect((await looked(alike, undefined, lead)).colour).toBe('green');
    }
  });

  it('asks nothing of a website that’s everybody’s, whoever said it was the employer’s', async () => {
    const site = 'https://www.linkedin.com/company/northwind';
    expect((await looked({}, undefined, { site })).addresses).toEqual([BOARD]);
  });

  it('takes a board’s icon only where it’s square', async () => {
    const on = northwind({ board: 'ashby' });
    const its = 'https://logos.example/square';
    const page = {
      'https://jobs.ashbyhq.com/northwind': answered(`"logoSquareImageUrl":"${its}"`),
    };
    expect((await looked({ ...page, [its]: RED }, on)).colour).toBe('red');
    expect((await looked({ ...page, [its]: await icon('#c21', 200, 100) }, on)).best).toBe(
      undefined,
    );
  });

  describe('with a careers site', () => {
    const careers = northwind({ board: 'careers', name: 'careers.northwind.example' });
    const OWN = 'https://careers.northwind.example';

    it('asks its company’s website first', async () => {
      const web = {
        [`${SITE}/`]: front('/icon.png'),
        [`${SITE}/icon.png`]: RED,
        [`${OWN}/`]: front('/icon.png'),
        [`${OWN}/icon.png`]: BLUE,
      };
      const first = await looked(web, careers);
      expect(first.colour).toBe('red');
      expect(first.addresses.some((address) => address.startsWith(OWN))).toBe(false);
      const { [`${SITE}/icon.png`]: _, ...without } = web;
      expect((await looked(without, careers)).colour).toBe('blue');
    });

    it('goes on to it only from an icon that’s tiny or isn’t square', async () => {
      const web = {
        [`${SITE}/`]: front('/icon.png'),
        [`${SITE}/icon.png`]: await icon('#c21', 48),
        [`${OWN}/`]: front('/icon.png'),
        [`${OWN}/icon.png`]: BLUE,
        'https://logos.example/fed': await icon('#1a4', 48),
        'https://logos.example/wide': await icon('#1a4', 200, 100),
      };
      const from = async (lead?: Lead) => {
        const { colour, addresses } = await looked(web, careers, lead);
        return [colour, new Set(addresses.map((one) => new URL(one).host)).size];
      };
      expect(await from()).toEqual(['red', 1]);
      expect(await from({ logo: 'https://logos.example/fed' })).toEqual(['green', 1]);
      expect(await from({ logo: 'https://logos.example/wide' })).toEqual(['red', 2]);
      const small = { ...web, [`${SITE}/icon.png`]: await icon('#c21', 24) };
      expect((await looked(small, careers)).colour).toBe('blue');
    });

    it('asks nothing of a domain that isn’t by its name, or that it’s on already', async () => {
      const on = (name: string) => looked({}, northwind({ board: 'careers', name }));
      const { addresses } = await on('northwind.harbour.example');
      expect(new Set(addresses.map((one) => new URL(one).host))).toEqual(
        new Set(['northwind.harbour.example']),
      );
      for (const name of ['northwind.example', 'www.northwind.example']) {
        const its = (await on(name)).addresses;
        expect(new Set(its.map((one) => new URL(one).host))).toEqual(new Set([name]));
        expect(its).toHaveLength(new Set(its).size);
      }
    });

    describe('whose front page has no good icon', () => {
      const JOB = `${OWN}/jobs/7`;
      /** The page of a job, whose company has a logo here, with these icons. */
      const jobPage = (logo?: string, ...icons: string[]) => {
        const hiringOrganization = {
          name: 'Northwind Freight',
          ...(logo !== undefined && { logo }),
        };
        const posting = { '@type': 'JobPosting', title: 'Diver', hiringOrganization };
        const said = `<script type="application/ld+json">${JSON.stringify(posting)}</script>`;
        return answered(`${said}${String((front(...icons) as { data: unknown }).data)}`);
      };
      const on = (web: Web, job = 'jobs/7') => looked(web, careers, undefined, job);
      /** A page with a logo at its top. */
      const headed = (page: Answer, logo: string) =>
        answered(`${String((page as { data: unknown }).data)}<img class="logo" src="${logo}">`);

      it('takes the logo one of its jobs names, or that page’s icon', async () => {
        const web = {
          [JOB]: jobPage('/files/logo.png', '/icon.png'),
          [`${OWN}/files/logo.png`]: RED,
          [`${OWN}/icon.png`]: GREEN,
        };
        const named = await on(web);
        expect(named).toMatchObject({ colour: 'red', best: { from: `${OWN}/files/logo.png` } });
        expect(named.addresses).not.toContain(`${OWN}/icon.png`);
        for (const logo of [undefined, '/gone.png', 'http://', 'data:image/png;base64,AA==']) {
          const { colour, asked } = await on({ ...web, [JOB]: jobPage(logo, '/icon.png') });
          expect([logo, colour]).toEqual([logo, 'green']);
          const images = asked.filter(({ what }) => what === 'image').map(({ address }) => address);
          expect(images.every((one) => /^https:.*\.(?:png|ico)$/.test(one))).toBe(true);
        }
      });

      it('reads no job where the front page’s icon is good, or no job is known', async () => {
        const web = { [`${OWN}/`]: front('/icon.png'), [JOB]: jobPage('/logo.png') };
        const good = await on({ ...web, [`${OWN}/icon.png`]: await icon('#c21', 48) });
        expect(good.colour).toBe('red');
        expect(good.addresses).not.toContain(JOB);
        const wide = await on({ ...web, [`${OWN}/icon.png`]: await icon('#c21', 200, 100) });
        expect(wide.addresses).toContain(JOB);
        const { addresses } = await looked(web, careers);
        expect(addresses.filter((one) => one.includes('/jobs/'))).toEqual([]);
      });

      it('reads no job once the run’s time is over, nor on a site that isn’t to be read', async () => {
        const over = await on({ [`${OWN}/`]: failed(OUT_OF_TIME), [JOB]: jobPage('/logo.png') });
        expect([over.isCutShort, over.addresses.at(-1)]).toEqual([true, `${OWN}/`]);
        const shut = 'https://www.indeed.com';
        const kept = northwind({ board: 'careers', name: 'www.indeed.com' });
        const asked = (await looked({}, kept, undefined, 'jobs/7')).addresses;
        expect(asked.filter((one) => one.startsWith(shut))).toEqual([]);
        const leads = { [`${OWN}/robots.txt`]: answered('', `${shut}/robots.txt`) };
        expect((await on(leads)).addresses.filter((one) => one.startsWith(shut))).toEqual([]);
      });

      it('takes the logo at the top of either page, where no icon is good', async () => {
        const tiny = { [`${OWN}/tiny.png`]: await icon('#c21', 24) };
        const first = headed(front('/tiny.png'), '/top.png');
        const web = { ...tiny, [`${OWN}/`]: first, [`${OWN}/top.png`]: GREEN };
        const own = await on(web);
        expect([own.colour, own.best?.from]).toEqual(['green', `${OWN}/top.png`]);
        // It's as good as an icon, so no job is read.
        expect(own.addresses).not.toContain(JOB);
        const job = headed(jobPage('/tiny.png', '/tiny.png'), '/job-top.png');
        const jobs = { ...tiny, [JOB]: job, [`${OWN}/job-top.png`]: BLUE };
        expect((await on(jobs)).colour).toBe('blue');
        // One that's good leaves it be.
        const good = { ...web, [`${OWN}/tiny.png`]: await icon('#c21', 48) };
        expect((await on(good)).addresses).not.toContain(`${OWN}/top.png`);
      });

      it('asks for a picture once, whichever pages name it', async () => {
        const web = {
          [`${OWN}/`]: front('/icon.png'),
          [`${OWN}/icon.png`]: await icon('#c21', 24),
          [JOB]: jobPage('/icon.png', '/icon.png'),
        };
        const { colour, addresses } = await on(web);
        expect(colour).toBe('red');
        expect(addresses.filter((one) => one === `${OWN}/icon.png`)).toHaveLength(1);
      });

      it('reads it on a host with a port', async () => {
        const at = 'careers.northwind.example:8443';
        const web = {
          [`https://${at}/jobs/7`]: jobPage('/logo.png'),
          [`https://${at}/logo.png`]: RED,
        };
        const { colour } = await looked(
          web,
          northwind({ board: 'careers', name: at }),
          undefined,
          'jobs/7',
        );
        expect(colour).toBe('red');
      });

      describe('and a job that leads elsewhere', () => {
        /** What comes of a job that's led to an address, whose site has an icon and these rules. */
        const led = (to: string, logo: string | undefined, rules = '') => {
          const { origin } = new URL(to);
          const page = headed(jobPage(logo, '/icon.png'), '/top.png') as { data: unknown };
          return on({
            [JOB]: answered(page.data, to),
            [`${origin}/robots.txt`]: answered(rules),
            [`${origin}/icon.png`]: RED,
            [`${origin}/logo.png`]: GREEN,
            [`${origin}/top.png`]: GREEN,
            'https://files.example/logo.png': BLUE,
          });
        };

        it.each([
          'https://jobs.lever.co/northwind/7',
          'https://jobs.gem.com/northwind/7',
          'https://northwind.bamboohr.com/careers/7',
          'https://www.indeed.com/viewjob/7',
        ])('takes the logo it names, and never the icon of %s', async (to) => {
          expect((await led(to, 'https://files.example/logo.png')).colour).toBe('blue');
          const { best, addresses } = await led(to, undefined);
          expect(best).toBeUndefined();
          expect(addresses.filter((one) => one.startsWith(new URL(to).origin))).toEqual([]);
        });

        it('takes no logo from a site whose terms keep programs out', async () => {
          const { addresses } = await led('https://www.indeed.com/viewjob/7', '/logo.png');
          expect(addresses).not.toContain('https://www.indeed.com/logo.png');
        });

        it('takes the icon of another site of the employer’s, by the rules there', async () => {
          const to = 'https://work.northwind.example/7';
          expect((await led(to, undefined)).colour).toBe('red');
          const shut = await led(to, undefined, 'User-agent: *\nDisallow: /');
          expect([
            shut.best,
            shut.addresses.includes('https://work.northwind.example/icon.png'),
          ]).toEqual([undefined, false]);
          expect((await led(to, undefined, 'User-agent: *\nCrawl-delay: 61')).best).toBeUndefined();
          const { asked } = await led(to, undefined, 'User-agent: *\nCrawl-delay: 0.05');
          const [rules = 0, icon = 0] = asked
            .filter(({ address }) => address.startsWith('https://work.'))
            .map((one) => one.at);
          expect(icon - rules).toBeGreaterThanOrEqual(48);
        });
      });

      it('takes nothing from a page that has no job on it any more', async () => {
        const web = { [JOB]: front('/icon.png'), [`${OWN}/icon.png`]: RED };
        expect((await on(web)).best).toBeUndefined();
      });

      it('leaves it as long between two requests as it asks for, its rules read once', async () => {
        const slow = answered('User-agent: *\nCrawl-delay: 0.05');
        const pages = {
          [`${OWN}/`]: headed(front(), '/top.png'),
          [JOB]: headed(jobPage('/logo.png'), '/job-top.png'),
        };
        const web = { [`${OWN}/robots.txt`]: slow, ...pages };
        const times = (await on(web)).asked
          .filter(({ address }) => address.startsWith(OWN))
          .map((one) => one.at);
        // Its rules, its front page, the two icons it could have and the logo at its top, and then
        // the job, its logo and the one at its top.
        expect(times).toHaveLength(8);
        const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0));
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(48);
      });

      it('reads the job where the site leads, by the rules there', async () => {
        const www = 'https://www.careers.northwind.example';
        const web = {
          [`${OWN}/robots.txt`]: answered('', `${www}/robots.txt`),
          [`${www}/jobs/7`]: jobPage('/logo.png'),
          [`${www}/logo.png`]: RED,
        };
        expect((await on(web)).best?.from).toBe(`${www}/logo.png`);
        const rules = answered('User-agent: *\nDisallow: /jobs', `${www}/robots.txt`);
        const closed = await on({ ...web, [`${OWN}/robots.txt`]: rules });
        expect(closed.addresses.filter((one) => one.includes('/jobs/'))).toEqual([]);
        const part = answered('User-agent: *\nDisallow: /logo', `${www}/robots.txt`);
        expect((await on({ ...web, [`${OWN}/robots.txt`]: part })).best).toBeUndefined();
      });

      it('keeps to its robots.txt, which says nothing of a picture on another host', async () => {
        const logo = 'https://files.example/logo.png';
        const web = {
          [JOB]: jobPage(`${OWN}/logo.png`, logo),
          [`${OWN}/logo.png`]: GREEN,
          [logo]: RED,
        };
        const rules = (...lines: string[]) =>
          on({ ...web, [`${OWN}/robots.txt`]: answered(['User-agent: *', ...lines].join('\n')) });
        expect((await rules('Disallow: /files')).colour).toBe('green');
        const part = await rules('Disallow: /logo');
        expect([part.colour, part.addresses.includes(`${OWN}/logo.png`)]).toEqual(['red', false]);
        for (const line of ['Disallow: /jobs', 'Crawl-delay: 61']) {
          const closed = await rules(line);
          expect([closed.best, closed.addresses.includes(JOB)]).toEqual([undefined, false]);
        }
      });
    });

    it('finds it by a job’s page on a system where that has it', async () => {
      const its = northwind({ board: 'careers', name: 'northwind.softgarden.io' });
      const at = 'https://northwind.softgarden.io/job/7';
      const web = {
        [at]: answered(
          '<script type="application/ld+json">{"@type":"JobPosting","title":"Diver",' +
            '"hiringOrganization":{"logo":"https://files.example/logo.png"}}</script>',
        ),
        'https://files.example/logo.png': RED,
      };
      expect((await looked(web, its, undefined, 'job/7')).colour).toBe('red');
      // It can be in a language the page is led to.
      const led = { ...web, [at]: answered('', `${at}?l=en`), [`${at}?l=en`]: web[at] };
      const { colour, addresses } = await looked(led, its, undefined, 'job/7');
      expect([colour, addresses.slice(0, 2)]).toEqual(['red', [at, `${at}?l=en`]]);
    });

    it('asks for that page only where the employer lets a program, where each decides', async () => {
      const its = northwind({ board: 'careers', name: 'northwind.pinpointhq.com' });
      const there = 'https://northwind.pinpointhq.com';
      const [at, rules] = [`${there}/en/postings/7`, `${there}/robots.txt`];
      const on = (web: Web) => looked(web, its, undefined, 'en/postings/7');
      const keptFrom = (path: string) => answered(`User-agent: *\nDisallow: ${path}`);
      expect((await on({})).addresses).toEqual([rules, at]);
      for (const why of ['TypeError', 'HTTP 403']) {
        const { unanswered, addresses } = await on({ [rules]: failed(why) });
        expect([unanswered, addresses]).toEqual([why === 'TypeError', [rules]]);
      }
      const shut = await on({ [rules]: keptFrom('/en/postings') });
      expect([shut.unanswered, shut.addresses]).toEqual([false, [rules]]);
      // It's led to a page that's kept from programs.
      const led = await on({ [rules]: keptFrom('/fr/'), [at]: answered('', `${there}/fr/7`) });
      expect([led.unanswered, led.addresses]).toEqual([false, [rules, at]]);
    });

    it('never takes a job system’s icon for its own', async () => {
      const hosts = ['northwind.bamboohr.com', 'jobs.gem.com'];
      const web = Object.fromEntries(
        hosts.map((host) => [`https://${host}/apple-touch-icon.png`, RED]),
      );
      for (const name of hosts) {
        const { best, addresses } = await looked(web, northwind({ board: 'careers', name }));
        expect(best).toBeUndefined();
        expect(addresses).not.toContain(`https://${name}/`);
      }
    });
  });

  describe('on a website', () => {
    const page = { [BOARD]: boardPage(SITE) };
    const site = { ...page, [`${SITE}/`]: front('/icon.png'), [`${SITE}/icon.png`]: RED };
    const rules = (...lines: string[]) => answered(['User-agent: *', ...lines].join('\n'));

    it('keeps to its robots.txt', async () => {
      const at = `${SITE}/robots.txt`;
      const closed = await looked({ ...site, [at]: rules('Disallow: /') });
      expect(closed.addresses).toEqual([BOARD, at]);
      const part = await looked({ ...site, [at]: rules('Disallow: /icon') });
      expect(part.addresses).not.toContain(`${SITE}/icon.png`);
      expect(part.addresses).toContain(`${SITE}/favicon.ico`);
      // Which says nothing of a host its pictures are on.
      const elsewhere = 'https://files.example/icon.png';
      const web = { ...page, [`${SITE}/`]: front(elsewhere), [elsewhere]: RED };
      expect((await looked({ ...web, [at]: rules('Disallow: /icon') })).colour).toBe('red');
    });

    it('leaves it as long between two requests as it asks for, unless that’s over a minute', async () => {
      const at = `${SITE}/robots.txt`;
      const web = { ...page, [`${SITE}/`]: front('/icon.png') };
      const slow = await looked({ ...web, [at]: rules('Crawl-delay: 0.05') });
      const times = slow.asked
        .filter(({ address }) => address.startsWith(SITE))
        .map((one) => one.at);
      // The three images, after its robots.txt and its front page.
      expect(times).toHaveLength(5);
      const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(48);
      const slower = await looked({ ...site, [at]: rules('Crawl-delay: 61') });
      expect(slower.addresses).toEqual([BOARD, at]);
    });

    it('goes on where it answers at another name, by the rules there', async () => {
      const www = 'https://www.northwind.example';
      const there = {
        ...page,
        [`${www}/`]: answered('<link rel="icon" href="icon.png">', `${www}/en/`),
        [`${www}/en/icon.png`]: RED,
      };
      const byRobots: Web = { [`${SITE}/robots.txt`]: answered('', `${www}/robots.txt`) };
      const byFront: Web = { [`${SITE}/`]: answered('', `${www}/en/`) };
      for (const leads of [byRobots, byFront]) {
        const web = { ...there, ...leads };
        expect((await looked(web)).best?.from).toBe(`${www}/en/icon.png`);
      }
      const closed = { [`${www}/robots.txt`]: rules('Disallow: /') };
      const { addresses } = await looked({ ...there, ...byFront, ...closed });
      expect(addresses.at(-1)).toBe(`${www}/robots.txt`);
    });

    it('goes to each address once, whoever gives it and whatever leads there', async () => {
      const www = 'https://www.northwind.example';
      const lead = { site: `${SITE}/` };
      const { addresses } = await looked({ [BOARD]: boardPage(`${SITE}/about`) }, undefined, lead);
      expect(addresses).toContain(BOARD);
      expect(addresses).toHaveLength(new Set(addresses).size);
      // The board gives the name that the feed's led to.
      const led: Web = {
        [BOARD]: boardPage(www),
        [`${SITE}/robots.txt`]: answered('', `${www}/robots.txt`),
      };
      const other = (await looked(led, undefined, lead)).addresses;
      expect(other.filter((one) => one === `${www}/`)).toHaveLength(1);
      expect(other).not.toContain(`${www}/robots.txt`);
      // Or it gives the one that led there, or the feed the name that the board's leads to.
      const same = (await looked({ ...led, [BOARD]: boardPage(SITE) }, undefined, lead)).addresses;
      expect(same.filter((one) => one === `${SITE}/robots.txt`)).toHaveLength(1);
      const first = await looked({ ...led, [BOARD]: boardPage(SITE) }, undefined, { site: www });
      expect(first.addresses.filter((one) => one === `${www}/`)).toHaveLength(1);
      // Two that lead to each other lead nowhere, and so do any number that lead on.
      const leads = (from: string, to: string): Web => ({ [`${from}/`]: answered('', `${to}/`) });
      const back = await looked({ ...page, ...leads(SITE, www), ...leads(www, SITE) });
      expect(back.addresses).toHaveLength(5);
      const names = [
        SITE,
        ...Array.from({ length: 5 }, (_, at) => `https://n${String(at)}.example`),
      ];
      const on = names.map((name, at) => leads(name, names[at + 1] ?? SITE));
      const chain = await looked(Object.assign({ ...page }, ...on) as Web);
      expect(chain.addresses).toHaveLength(7);
    });

    it.each(['https://www.linkedin.com', 'https://www.tjx.com'])(
      'stops where it leads to one that isn’t the company’s, or keeps programs out: %s',
      async (other) => {
        const icon = { [`${other}/favicon.ico`]: RED };
        const robots = {
          ...site,
          ...icon,
          [`${SITE}/robots.txt`]: answered('', `${other}/robots.txt`),
        };
        expect((await looked(robots)).addresses).toEqual([BOARD, `${SITE}/robots.txt`]);
        const front = {
          ...site,
          ...icon,
          [`${SITE}/`]: answered('', `${other}/company/northwind`),
        };
        const { best, addresses } = await looked(front);
        expect([best, addresses.at(-1)]).toEqual([undefined, `${SITE}/`]);
      },
    );

    it('asks nothing of one whose terms keep programs out', async () => {
      const { addresses } = await looked({ [BOARD]: boardPage('https://www.tjx.com/') });
      expect(addresses).toEqual([BOARD]);
    });
  });

  it('says where something didn’t answer, but not where a website refused', async () => {
    const page = { [BOARD]: boardPage(SITE) };
    const robots = `${SITE}/robots.txt`;
    expect(await looked({ [BOARD]: failed('HTTP 502') })).toMatchObject({ unanswered: true });
    expect(await looked({ ...page, [robots]: failed('TypeError') })).toMatchObject({
      unanswered: true,
      isCutShort: false,
    });
    expect(await looked({ ...page, [robots]: failed('HTTP 403') })).toMatchObject({
      unanswered: false,
      isCutShort: false,
    });
    expect((await looked({ ...page, [robots]: failed('HTTP 403') })).addresses).toHaveLength(2);
    for (const busy of ['HTTP 429', 'HTTP 408', 'HTTP 403']) {
      expect(await looked({ [BOARD]: failed(busy) })).toMatchObject({ unanswered: true });
    }
  });

  describe('by a picture on a host of its own', () => {
    const [LOGO, RULES] = ['https://logos.example/marks/n.png', 'https://logos.example/robots.txt'];
    const lead = { logo: LOGO };

    it('asks what that lets a program do before it takes it', async () => {
      const keptFrom = (path: string) => ({
        ...{ [LOGO]: GREEN, [BOARD]: boardPage(null) },
        [RULES]: answered(`User-agent: *\nDisallow: ${path}`),
      });
      for (const path of ['/', '/marks/']) {
        const { best, unanswered, addresses } = await looked(keptFrom(path), undefined, lead);
        expect([best, unanswered]).toEqual([undefined, false]);
        expect(addresses).toEqual([RULES, BOARD]);
      }
      expect((await looked(keptFrom('/letters/'), undefined, lead)).colour).toBe('green');
    });

    it('takes it where the host refuses to say, as a file host does of what it hasn’t got', async () => {
      const web = { [LOGO]: GREEN, [RULES]: failed('HTTP 403') };
      expect(await looked(web, undefined, lead)).toMatchObject({
        ...{ colour: 'green', unanswered: false },
      });
    });

    it('leaves it for another day where the host doesn’t answer', async () => {
      for (const why of ['TypeError', 'HTTP 503', 'HTTP 429']) {
        const web = { [LOGO]: GREEN, [RULES]: failed(why) };
        const { best, unanswered, addresses } = await looked(web, undefined, lead);
        expect([best, unanswered]).toEqual([undefined, true]);
        expect(addresses).not.toContain(LOGO);
      }
      const late = await looked({ [LOGO]: GREEN, [RULES]: failed(OUT_OF_TIME) }, undefined, lead);
      expect(late).toMatchObject({ isCutShort: true, unanswered: false });
    });
  });

  it.each([OUT_OF_TIME, GIVEN_UP])('stops where it can’t ask: %s', async (why) => {
    const web = { [BOARD]: boardPage(SITE), [`${SITE}/robots.txt`]: failed(why) };
    const careers = northwind({ board: 'careers', name: 'careers.northwind.example' });
    for (const cut of [web, { [BOARD]: failed(why) }]) {
      expect(await looked(cut)).toMatchObject({ isCutShort: true, unanswered: false });
    }
    expect((await looked(web, careers)).addresses).toEqual([`${SITE}/robots.txt`]);
    expect((await looked(web, undefined, { site: SITE })).addresses).toHaveLength(1);
    const image = { ...web, [`${SITE}/robots.txt`]: answered(''), [`${SITE}/`]: front('/a.png') };
    const cut = await looked({ ...image, [`${SITE}/a.png`]: failed(why) });
    expect([cut.isCutShort, cut.addresses.at(-1)]).toEqual([true, `${SITE}/a.png`]);
  });
});

it('has the sites on a job system wait their turn together, and those on their own apart', () => {
  const lane = (board: BoardEmployer['board'], name: string) => laneOf(northwind({ board, name }));
  expect(lane('greenhouse', 'northwind')).toBe('greenhouse');
  expect(lane('careers', 'northwind.bamboohr.com')).toBe('bamboohr.com');
  expect(lane('careers', 'jobs.gem.com')).toBe('jobs.gem.com');
  expect(lane('careers', 'careers.northwind.example')).toBe('careers');
});

describe('the logos of a folder’s employers', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  /** Writes the files of a folder, in which each of these employers has this many jobs. */
  function hiring(employers: readonly (readonly [BoardEmployer, number])[]) {
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(employers.map(([one]) => one)));
    let made = 0;
    const jobs = (count: number): BoardJob[] =>
      Array.from({ length: count }, () => ({
        job: String((made += 1)),
        title: 'Software Engineer',
        places: [],
        countries: ['SE'],
        regions: [],
        remote: false,
      }));
    writeHeld(
      folder,
      new Map(employers.map(([one, count]) => [keyOf(one), { readAt: NOW, jobs: jobs(count) }])),
    );
    writeFiles(folder, NOW, { fewer: true });
  }
  /** Writes them with a job that only a feed has, whose board has no page for an employer's logo. */
  function hiringByFeed() {
    hiring([[northwind(), 0]]);
    const job = { job: '1', title: 'Diver', places: [], countries: ['SE'], regions: [] };
    const listed = { company: 'Northwind Freight', seenAt: NOW, job: { ...job, remote: true } };
    writeFileSync(join(folder, 'himalayas.json'), JSON.stringify({ readAt: NOW, front: [] }));
    writeEntries(join(folder, 'himalayas-jobs'), [['northwind/1', listed]]);
    writeFiles(folder, NOW);
  }
  const HARBOUR = northwind({ name: 'harbour', company: 'Harbour Ferries' });
  const HARBOURS = 'https://job-boards.greenhouse.io/harbour';
  const LOGO = 'https://logos.example/northwind';
  const WEB = { [BOARD]: boardPage(null, LOGO), [LOGO]: RED };

  it('are each kept with where they were found, and said by board', async () => {
    hiring([
      [HARBOUR, 1],
      [northwind(), 3],
    ]);
    const { ask, addresses } = asker(WEB);
    expect(await findLogos(folder, ask, NOW)).toBe(
      [
        '2 of the 2 due looked at',
        '  greenhouse: 1 logos of 2 looked at of 2, with 75% of the jobs',
        '  all: 1 logos of 2 looked at of 2, with 75% of the jobs',
        '  Stock pictures passed over: 0',
      ].join('\n'),
    );
    // The one with the most jobs first.
    expect(addresses().slice(0, 2)).toEqual([BOARD, HARBOURS]);
    const found = readLogos(folder);
    expect(found.get('greenhouse:harbour')).toEqual({ triedAt: NOW });
    expect(found.get('greenhouse:northwind')).toMatchObject({
      triedAt: NOW,
      logo: { rank: 5, from: LOGO, company: 'Northwind Freight' },
    });
    expect(await colourOf(found.get('greenhouse:northwind')?.logo?.image)).toBe('red');
  });

  it('are looked for where a feed said, by the employer’s key', async () => {
    hiring([[northwind(), 1]]);
    addLeads(folder, new Map([['greenhouse:northwind', { logo: 'https://logos.example/fed' }]]));
    const { ask, addresses } = asker({ 'https://logos.example/fed': GREEN });
    await findLogos(folder, ask, NOW);
    expect(addresses()).toEqual(['https://logos.example/robots.txt', 'https://logos.example/fed']);
  });

  it('ask the host of their pictures once what it lets a program do, for them all', async () => {
    hiring([
      [northwind(), 2],
      [HARBOUR, 1],
    ]);
    const rules = 'https://logos.example/robots.txt';
    const web = { ...WEB, [HARBOURS]: boardPage(null, 'https://logos.example/harbour') };
    const { ask, addresses } = asker({ ...web, 'https://logos.example/harbour': BLUE });
    await findLogos(folder, ask, NOW);
    expect(addresses().filter((address) => address === rules)).toHaveLength(1);
    expect([...readLogos(folder).values()].filter(({ logo }) => logo)).toHaveLength(2);
  });

  it('are left for 30 days where their picture’s host keeps programs out', async () => {
    hiringByFeed();
    addLeads(folder, new Map([['himalayas:northwind', { logo: LOGO }]]));
    const web = { 'https://logos.example/robots.txt': answered('User-agent: *\nDisallow: /') };
    const asked = async (days: number) => {
      const { ask, addresses } = asker({ ...web, [LOGO]: RED });
      await findLogos(folder, ask, NOW + days * DAY);
      return addresses().length;
    };
    expect([await asked(0), await asked(29), await asked(30)]).toEqual([1, 0, 1]);
  });

  it('are left for 90 days, and for 30 where there was none, and 3 where one didn’t answer', async () => {
    const quiet = northwind({ name: 'quiet', company: 'Quiet Harbour' });
    hiring([
      [northwind(), 3],
      [HARBOUR, 2],
      [quiet, 1],
    ]);
    const web = { ...WEB, 'https://job-boards.greenhouse.io/quiet': failed('TypeError') };
    await findLogos(folder, asker(web).ask, NOW);
    /** Who's looked at once that long has gone by, by the end of their page's address. */
    const later = async (days: number, less = 0) => {
      const { ask, addresses } = asker(web);
      await findLogos(folder, ask, NOW + days * DAY - less);
      const pages = addresses().filter((address) => address.includes('greenhouse'));
      return pages.map((address) => address.split('/').at(-1));
    };
    expect([await later(3, 1), await later(3)]).toEqual([[], ['quiet']]);
    expect([await later(30, 1), await later(30)]).toEqual([['quiet'], ['harbour']]);
    expect([await later(90, 1), await later(90)]).toEqual([['quiet', 'harbour'], ['northwind']]);
  });

  it.each([
    [24, 1],
    [180, 0],
  ])('are looked for once more where the one from long ago is %i wide', async (width, times) => {
    hiring([[northwind(), 1]]);
    const fed = 'https://logos.example/fed';
    addLeads(folder, new Map([['greenhouse:northwind', { logo: fed }]]));
    const web = { [fed]: await icon('#1a4', width) };
    const before = Date.parse('2026-12-29T09:00:00Z');
    await findLogos(folder, asker(web).ask, before);
    const { ask, addresses } = asker(web);
    await findLogos(folder, ask, before + DAY);
    await findLogos(folder, ask, before + 2 * DAY);
    expect(addresses().filter((address) => address === fed)).toHaveLength(times);
  });

  it('are looked for once more on a board where there’s more to look at since', async () => {
    hiring([
      [northwind(), 1],
      [northwind({ board: 'lever' }), 1],
      [northwind({ board: 'teamtailor' }), 1],
    ]);
    const ON_LEVER = 'https://jobs.lever.co/northwind';
    const ON_TEAMTAILOR = ['', 'robots.txt'].map((at) => `https://northwind.teamtailor.com/${at}`);
    /** The pages that were asked for, that many days after the last run without it. */
    const later = async (days: number) => {
      const { ask, addresses } = asker({});
      await findLogos(folder, ask, Date.parse('2026-12-29T19:00:00Z') + days * DAY);
      return addresses().toSorted();
    };
    expect(await later(0)).toEqual([BOARD, ON_LEVER, ...ON_TEAMTAILOR]);
    expect(await later(1)).toEqual([BOARD, ...ON_TEAMTAILOR]);
    expect(await later(2)).toEqual([]);
  });

  it('are looked for once more on a job system whose pages were first looked at since', async () => {
    const hosts = [
      'bamboohr.com',
      'careerplug.com',
      'gupy.io',
      'softgarden.io',
      'zohorecruit.com',
    ].map((domain) => `northwind.${domain}`);
    hiring([[northwind(), 0]]);
    const sites = hosts.map((host, at) => {
      const job = { job: 'jobs/7', title: `Diver ${String(at)}`, places: [], countries: ['SE'] };
      const its = { said: '', readAt: NOW, job: { ...job, regions: [], remote: false } };
      const site = { readAt: NOW, triedAt: NOW, company: 'Northwind Freight' };
      return [host, { ...site, jobs: { 'jobs/7': its } }] as const;
    });
    writeEntries(join(folder, 'systems'), sites);
    writeFiles(folder, NOW, { fewer: true });
    /** Whose pages were asked for, that many days after the last run without them. */
    const later = async (days: number) => {
      const { ask, addresses } = asker({});
      await findLogos(folder, ask, Date.parse('2026-12-30T17:00:00Z') + days * DAY);
      return addresses().map((address) => new URL(address).hostname);
    };
    expect(new Set(await later(0))).toEqual(new Set(hosts));
    expect(new Set(await later(1))).toEqual(new Set(hosts.slice(1)));
    expect(await later(2)).toEqual([]);
  });

  describe('on Gem, which has every employer on one host', () => {
    const page = (picture: string) => answered(`<meta property="og:image" content="${picture}"/>`);
    const DRAWN = { [`${SITE}/1`]: RED, [`${SITE}/2`]: GREEN, [`${SITE}/3`]: BLUE };
    /** The colour of the logo each of these shows, by the one of the pictures its page there has. */
    async function shown(...companies: (readonly [string, number])[]) {
      hiring([[northwind(), 1]]);
      const kept = companies.map(([company], at) => {
        const name = `n${String(at)}`;
        const job = { job: `${name}/7`, title: `Diver ${name}`, places: [], countries: ['SE'] };
        const its = { said: '', readAt: NOW, job: { ...job, regions: [], remote: false } };
        const site = { readAt: NOW, triedAt: NOW, company, jobs: { [job.job]: its } };
        return [`jobs.gem.com/${name}`, site] as const;
      });
      writeEntries(join(folder, 'systems'), kept);
      writeFiles(folder, NOW);
      const pages = companies.map(([, picture], at) => [
        `https://jobs.gem.com/n${String(at)}`,
        page(`${SITE}/${String(picture)}`),
      ]);
      const web = { ...DRAWN, ...(Object.fromEntries(pages) as Web) };
      await findLogos(folder, asker(web).ask, NOW);
      const { packs } = logoPacks(folder, { fewer: true });
      return Promise.all(
        companies.map(([company]) => {
          const its = packs[logoPackOf(companyAsked(company))]?.[companyAsked(company)];
          return colourOf(its?.images[its.of['careers:jobs.gem.com'] ?? 0]);
        }),
      );
    }

    it('are each employer’s own', async () => {
      const all = [['Harbour Ferries', 1] as const, ['Kelpline', 2] as const];
      expect(await shown(...all, ['Tidewater', 3])).toEqual(['red', 'green', 'blue']);
    });

    it('are nobody’s where unrelated ones share a picture', async () => {
      const all = [['Harbour Ferries', 1] as const, ['Kelpline', 1] as const];
      expect(await shown(...all, ['Tidewater', 1])).toEqual([undefined, undefined, undefined]);
    });

    it.each(['Kelpline', 'Kelpline Inc.'])(
      'aren’t shown for two of one name, which nothing tells apart there: Kelpline and %s',
      async (other) => {
        const all = [['Harbour Ferries', 1] as const, ['Kelpline', 2] as const];
        expect(await shown(...all, [other, 3])).toEqual(['red', undefined, undefined]);
      },
    );
  });

  it('are looked for on a careers site’s jobs too, where a run before that found none', async () => {
    hiring([[HARBOUR, 2]]);
    const site = (name: string, company: string) => {
      const job = { job: 'jobs/7', title: 'Diver', places: [], countries: ['SE'], regions: [] };
      const jobs = { 'jobs/7': { company, readAt: NOW, job: { ...job, remote: false } } };
      return [name, { readAt: NOW, triedAt: NOW, others: {}, refused: {}, jobs }] as const;
    };
    writeEntries(join(folder, 'careers'), [
      site('jobs.northwind.example', 'Northwind Freight'),
      site('jobs.quiet.example', 'Quiet Harbour'),
    ]);
    writeFiles(folder, NOW);
    const icon = { 'https://jobs.quiet.example/apple-touch-icon.png': RED };
    /** The sites that were asked, that many days after a run that didn't look at jobs, and the jobs. */
    const later = async (days: number) => {
      const { ask, addresses } = asker(icon);
      await findLogos(folder, ask, Date.parse('2026-12-29T09:00:00Z') + days * DAY);
      const hosts = new Set(addresses().map((one) => new URL(one).host));
      const jobs = addresses().filter((one) => one.includes('/jobs/'));
      return { hosts: [...hosts].filter((host) => host.startsWith('job')).toSorted(), jobs };
    };
    const [NORTHWINDS, QUIETS] = ['jobs.northwind.example', 'jobs.quiet.example'];
    const jobs = [`https://${NORTHWINDS}/jobs/7`];
    expect(await later(0)).toEqual({
      hosts: ['job-boards.greenhouse.io', NORTHWINDS, QUIETS],
      jobs,
    });
    expect(await later(1)).toEqual({ hosts: ['job-boards.greenhouse.io', NORTHWINDS], jobs });
    expect(await later(2)).toEqual({ hosts: [], jobs: [] });
  });

  it('are looked for first where they never were', async () => {
    hiring([[northwind(), 3]]);
    await findLogos(folder, asker(WEB).ask, NOW);
    hiring([
      [northwind(), 3],
      [HARBOUR, 1],
    ]);
    const { ask, addresses } = asker(WEB);
    await findLogos(folder, ask, NOW + 90 * DAY);
    expect(addresses().slice(0, 2)).toEqual([HARBOURS, BOARD]);
  });

  it.each(['TypeError', OUT_OF_TIME])(
    'are kept where the rest of the search was: %s',
    async (why) => {
      hiring([[northwind(), 1]]);
      const fed = 'https://logos.example/fed';
      addLeads(folder, new Map([['greenhouse:northwind', { logo: fed, site: SITE }]]));
      const web = { [fed]: await icon('#1a4', 24), [`${SITE}/robots.txt`]: failed(why) };
      await findLogos(folder, asker(web).ask, NOW);
      const { logo, ...rest } = readLogos(folder).get('greenhouse:northwind') ?? {};
      expect([logo?.from, rest]).toEqual([fed, { triedAt: NOW, site: SITE }]);
    },
  );

  it('are looked for again where a website is named since, unless there’s a good one', async () => {
    const good = northwind({ name: 'tidewater', company: 'Tidewater Nets' });
    hiring([
      [northwind(), 3],
      [HARBOUR, 2],
      [good, 1],
    ]);
    const tidewater = 'https://job-boards.greenhouse.io/tidewater';
    const web = {
      [BOARD]: boardPage(null, 'https://logos.example/small'),
      'https://logos.example/small': await icon('#c21', 24),
      [tidewater]: boardPage(null, LOGO),
      [LOGO]: RED,
    };
    await findLogos(folder, asker(web).ask, NOW);
    const site = (name: string) => `https://${name}.example/`;
    const at = (name: string, to = name) => [`greenhouse:${name}`, { site: site(to) }] as const;
    /** Whose website was asked in a run a while later, by their icon there. */
    const asked = async (days: number, ...leads: (readonly [string, { site: string }])[]) => {
      addLeads(folder, new Map(leads));
      const icons = ['northwind', 'harbour', 'tidewater'].map(
        (name) => `${site(name)}apple-touch-icon.png`,
      );
      const { ask, addresses } = asker({ ...web, [icons[0] ?? '']: GREEN });
      await findLogos(folder, ask, NOW + days * DAY);
      return icons.map((one) => addresses().includes(one));
    };
    expect(await asked(1, at('northwind'), at('tidewater'))).toEqual([true, false, false]);
    const found = readLogos(folder).get('greenhouse:northwind');
    expect(found).toMatchObject({ site: site('northwind'), triedAt: NOW + DAY });
    expect(await colourOf(found?.logo?.image)).toBe('green');
    // Harbour's gave none, so it's left until another is named.
    expect(await asked(2, at('harbour'))).toEqual([false, true, false]);
    expect(await asked(3)).toEqual([false, false, false]);
    expect(await asked(4, at('harbour', 'harbour-ferries'))).toEqual([false, false, false]);
    expect(readLogos(folder).get('greenhouse:harbour')).toEqual({
      triedAt: NOW + 4 * DAY,
      site: site('harbour-ferries'),
    });
  });

  it.each([
    ['there’s none any more', {}],
    ['it’s refused', { ...WEB, [LOGO]: failed('HTTP 403') }],
  ])('keep the one there was where %s', async (_, later) => {
    hiring([[northwind(), 1]]);
    await findLogos(folder, asker(WEB).ask, NOW);
    const before = readLogos(folder).get('greenhouse:northwind');
    // However long ago that was, as it has jobs.
    await findLogos(folder, asker(later).ask, NOW + 200 * DAY);
    const after = readLogos(folder).get('greenhouse:northwind');
    expect(after).toEqual({ ...before, triedAt: NOW + 200 * DAY });
  });

  it('let the one there was go where its host keeps programs from it now', async () => {
    hiring([[northwind(), 1]]);
    await findLogos(folder, asker(WEB).ask, NOW);
    expect(readLogos(folder).get('greenhouse:northwind')?.logo?.from).toBe(LOGO);
    const shut = answered('User-agent: *\nDisallow: /');
    const web = { ...WEB, 'https://logos.example/robots.txt': shut };
    await findLogos(folder, asker(web).ask, NOW + 90 * DAY);
    expect(readLogos(folder).get('greenhouse:northwind')).toEqual({ triedAt: NOW + 90 * DAY });
  });

  it.each([
    ['TypeError', { triedAt: NOW + 90 * DAY, site: SITE, unanswered: true }],
    [OUT_OF_TIME, { triedAt: NOW }],
  ])('keep a better one where not all of it answered later: %s', async (why, how) => {
    hiring([[northwind(), 1]]);
    await findLogos(folder, asker(WEB).ask, NOW);
    const { logo } = readLogos(folder).get('greenhouse:northwind') ?? {};
    const lead = 'https://logos.example/tiny';
    addLeads(folder, new Map([['greenhouse:northwind', { logo: lead, site: SITE }]]));
    const tiny = { [lead]: await icon('#1a4', 24) };
    const partly = { ...tiny, [`${SITE}/robots.txt`]: failed(why) };
    await findLogos(folder, asker(partly).ask, NOW + 90 * DAY);
    expect(readLogos(folder).get('greenhouse:northwind')).toEqual({ logo, ...how });
    // One that all of it gave is the best there is now.
    await findLogos(folder, asker(tiny).ask, NOW + 190 * DAY);
    expect(readLogos(folder).get('greenhouse:northwind')?.logo).toMatchObject({ rank: 1 });
    // One as good is taken either way.
    await findLogos(folder, asker(partly).ask, NOW + 280 * DAY);
    expect(readLogos(folder).get('greenhouse:northwind')?.triedAt).toBe(NOW + 280 * DAY);
    expect(readLogos(folder).get('greenhouse:northwind')).not.toHaveProperty('unanswered');
  });

  it.each(['HTTP 429', OUT_OF_TIME])(
    'are looked for again soon where there’s one that’s only better than none: %s',
    async (why) => {
      hiring([[northwind(), 1]]);
      const lead = 'https://logos.example/long';
      addLeads(folder, new Map([['greenhouse:northwind', { logo: lead }]]));
      const web = { ...WEB, [lead]: await icon('#13c', 200, 30) };
      await findLogos(folder, asker({ ...web, [BOARD]: failed(why) }).ask, NOW);
      const { logo, ...how } = readLogos(folder).get('greenhouse:northwind') ?? {};
      expect([logo?.from, how]).toEqual([lead, { triedAt: NOW, unanswered: true }]);
      await findLogos(folder, asker(web).ask, NOW + 3 * DAY);
      expect(readLogos(folder).get('greenhouse:northwind')).toEqual({
        ...{ triedAt: NOW + 3 * DAY },
        ...{ logo: expect.objectContaining({ from: LOGO }) as unknown },
      });
    },
  );

  it('are as due as they were where the run had no time to ask', async () => {
    hiring([
      [northwind(), 2],
      [HARBOUR, 1],
    ]);
    const { ask } = asker({ ...WEB, [HARBOURS]: failed(OUT_OF_TIME) });
    expect(await findLogos(folder, ask, NOW)).toContain('1 of the 2 due looked at');
    expect([...readLogos(folder).keys()]).toEqual(['greenhouse:northwind']);
  });

  it('are as due as they were where there’s nowhere to look until a feed says', async () => {
    const fed = 'https://logos.example/fed';
    const { ask, addresses } = asker({ [fed]: GREEN });
    hiringByFeed();
    expect(await findLogos(folder, ask, NOW)).toContain('0 of the 1 due looked at');
    expect([addresses(), readLogos(folder).size]).toEqual([[], 0]);
    addLeads(folder, new Map([['himalayas:northwind', { logo: fed }]]));
    await findLogos(folder, ask, NOW + DAY);
    expect(readLogos(folder).get('himalayas:northwind')?.logo?.from).toBe(fed);
  });

  it('are let go half a year after an employer’s last jobs', async () => {
    hiring([[northwind(), 1]]);
    await findLogos(folder, asker(WEB).ask, NOW);
    hiring([[HARBOUR, 1]]);
    const keys = async (days: number) => {
      await findLogos(folder, asker({}).ask, NOW + days * DAY);
      return [...readLogos(folder).keys()].toSorted();
    };
    expect(await keys(179)).toEqual(['greenhouse:harbour', 'greenhouse:northwind']);
    expect(await keys(180)).toEqual(['greenhouse:harbour']);
  });

  it('are one for all the companies on a careers site', async () => {
    hiring([[HARBOUR, 1]]);
    /** A careers site with this many jobs at each company. */
    const site = (name: string, companies: Readonly<Record<string, number>>) => {
      const jobs = Object.entries(companies).flatMap(([company, count]) =>
        Array.from({ length: count }, (_, at) => {
          const id = `jobs/${company.length.toString()}-${String(at)}`;
          const job = { job: id, title: 'Diver', places: [], countries: ['SE'], regions: [] };
          return [id, { company, readAt: NOW, job: { ...job, remote: false } }] as const;
        }),
      );
      const read = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
      return [name, { ...read, jobs: Object.fromEntries(jobs) }] as const;
    };
    writeEntries(join(folder, 'careers'), [
      site('jobs.quiet.example', { 'Quiet Harbour': 4 }),
      site('jobs.northwind.example', { Tidewater: 2, 'Northwind Freight': 3 }),
    ]);
    writeFiles(folder, NOW);
    const { ask, addresses } = asker({ [`${SITE}/apple-touch-icon.png`]: RED });
    // Five of its nine jobs, which are the most on any site.
    expect(await findLogos(folder, ask, NOW)).toContain(
      '  careers: 1 logos of 2 looked at of 2, with 56% of the jobs',
    );
    // For the one with the most of them, which its domain is by the name of.
    expect(addresses().find((one) => one.endsWith('/robots.txt'))).toBe(`${SITE}/robots.txt`);
    expect(readLogos(folder).get('careers:jobs.northwind.example')?.logo).toBeDefined();
  });

  it('are still looked for where something goes wrong with one, which is tried again soon', async () => {
    hiring([
      [HARBOUR, 3],
      [northwind(), 1],
    ]);
    const { ask } = asker(WEB);
    let wrong = HARBOURS;
    const breaks = (address: string, ...how: [Asked?, Within?]) =>
      address === wrong ? Promise.reject(new TypeError('Invalid URL')) : ask(address, ...how);
    const said = await findLogos(folder, breaks, NOW);
    expect(said).toContain('1 of the 2 due looked at');
    expect(said).toContain('1 went wrong, such as TypeError: Invalid URL');
    const found = readLogos(folder);
    expect(found.get('greenhouse:northwind')?.logo).toBeDefined();
    expect(found.get('greenhouse:harbour')).toEqual({ triedAt: NOW, unanswered: true });
    // One that had a logo keeps it.
    wrong = BOARD;
    expect(await findLogos(folder, breaks, NOW + 3 * DAY)).toMatch(/^1 of the 1 due looked at/);
    await findLogos(folder, breaks, NOW + 90 * DAY);
    const kept = readLogos(folder).get('greenhouse:northwind');
    expect([kept?.logo?.from, kept?.unanswered]).toEqual([LOGO, true]);
  });

  describe('where a site builder gives its sites a picture of its own', () => {
    const QUIET = northwind({ name: 'quiet', company: 'Quiet Harbour' });
    const THREE = [northwind(), HARBOUR, QUIET];
    /** Employers whose websites have that maker's icons, and the logo each gave its board, if any. */
    const made = (icons: readonly Answer[], logos: Readonly<Record<string, Answer | undefined>>) =>
      Object.fromEntries(
        Object.entries(logos).flatMap(([name, logo]) => {
          const [site, given] = [`https://${name}.example`, `https://logos.example/${name}`];
          return [
            [
              `https://job-boards.greenhouse.io/${name}`,
              boardPage(site, logo === undefined ? null : given),
            ],
            [`${site}/`, front(...icons.map((_, at) => `/icon-${String(at)}.png`))],
            ...icons.map((one, at) => [`${site}/icon-${String(at)}.png`, one]),
            ...(logo === undefined ? [] : [[given, logo]]),
          ] as [string, Answer][];
        }),
      );
    const colours = async () => {
      const found = readLogos(folder);
      const its = THREE.map((one) => colourOf(found.get(keyOf(one))?.logo?.image));
      return Promise.all(its);
    };

    it('are looked for further in the same run, however many sizes it has', async () => {
      const nets = northwind({ name: 'tidewater', company: 'Tidewater Nets' });
      hiring([...THREE, nets].map((one) => [one, 1]));
      // Better than what they gave their boards, which is wide.
      const icons = [RED, await icon('#c21', 40)];
      const [green, blue] = [await icon('#1a4', 200, 60), await icon('#13c', 200, 60)];
      const web = {
        ...made(icons, { northwind: green, harbour: blue, quiet: undefined }),
        ...made([GREEN], { tidewater: undefined }),
      };
      const { ask, addresses } = asker(web);
      const said = await findLogos(folder, ask, NOW);
      expect(await colours()).toEqual(['green', 'blue', undefined]);
      expect(readLogos(folder).get('greenhouse:quiet')).toEqual({ triedAt: NOW });
      // The one with an icon of its own is looked at once.
      expect(said).toMatch(/^10 of the 10 due looked at\n/);
      expect(addresses().filter((one) => one.includes('tidewater'))).toHaveLength(4);
      expect(said).toContain('  Stock pictures passed over: 2');
    });

    it('are looked for again at once where a run before took that for theirs', async () => {
      hiring(THREE.map((one) => [one, 1]));
      const web = made([RED], { northwind: GREEN, harbour: undefined, quiet: undefined });
      const { best } = await look(northwind(), undefined, asker(web).ask);
      const logo = (name: string) => ({ ...best, from: `https://${name}.example/icon-0.png` });
      writeEntries(
        join(folder, 'logos', 'found'),
        THREE.map((one) => [keyOf(one), { triedAt: NOW, logo: logo(one.name) }]),
      );
      const { ask, addresses } = asker(web);
      await findLogos(folder, ask, NOW + DAY);
      expect(await colours()).toEqual(['green', undefined, undefined]);
      // Those with none of their own are left for a while, as any are.
      const before = addresses().length;
      await findLogos(folder, ask, NOW + 2 * DAY);
      expect(addresses()).toHaveLength(before);
    });

    it('are never that one again, whoever else has it', async () => {
      hiring(THREE.map((one) => [one, 1]));
      const none = { northwind: GREEN, harbour: undefined, quiet: undefined };
      await findLogos(folder, asker(made([RED], none)).ask, NOW);
      const nets = northwind({ name: 'tidewater', company: 'Tidewater Nets' });
      hiring([...THREE, nets].map((one) => [one, 1]));
      await findLogos(folder, asker(made([RED], { tidewater: undefined })).ask, NOW + DAY);
      expect(readLogos(folder).get('greenhouse:tidewater')).toEqual({ triedAt: NOW + DAY });
    });

    it('are looked for no further once the run’s time is over', async () => {
      hiring(THREE.map((one) => [one, 1]));
      const web = made([RED], { northwind: GREEN, harbour: BLUE, quiet: undefined });
      let asked = 0;
      const { ask } = asker(web);
      // Time for each to read its board, its website and an icon, and no more.
      const until = (address: string, ...how: [Asked?, Within?]) =>
        (asked += 1) > 12 ? Promise.resolve(failed(OUT_OF_TIME)) : ask(address, ...how);
      expect(await findLogos(folder, until, NOW)).toMatch(/^3 of the 6 due looked at/);
      expect(await colours()).toEqual(['red', 'red', 'red']);
      // They're as due as they were.
      await findLogos(folder, ask, NOW + DAY);
      expect(await colours()).toEqual(['green', 'blue', undefined]);
    });
  });

  it('are none in a folder with nobody’s jobs, and nothing’s let go', async () => {
    hiring([[northwind(), 0]]);
    await expect(findLogos(folder, asker(WEB).ask, NOW)).rejects.toThrow('Nobody has jobs');
    expect(existsSync(join(folder, 'logos'))).toBe(false);
  });
});
