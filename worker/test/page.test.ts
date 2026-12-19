import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { figuresOf } from '../src/figures';
import { FONTS } from '../src/fonts';
import { handle } from '../src/handle';
import { CODES_SHOWN, count, dateOf, esc, renderPage, shareOf } from '../src/page';
import type { PublicTotals } from '../src/public';
import { followingTheSystem, STYLE } from '../src/style';

/* The public totals as a page: what it shows of the totals, in words and numbers, and how it's served. */

const ORIGIN = 'https://totals.example';
const NOW = new Date('2026-12-13T12:00:00Z');

/** An invented month of totals. */
const TOTALS: PublicTotals = {
  as: 'reported by installs',
  total: {
    reports: 1_204,
    'version: 0.1.0': 1_180,
    'version: other': 24,
    'browser: chrome': 900,
    'browser: firefox': 204,
    'browser: edge': 100,
    'os: win': 600,
    'os: mac': 604,
    'fills started: Workday': 30_000,
    'fills finished: Workday': 25_000,
    'fields filled: Workday': 400_000,
    'fields left: Workday': 60_000,
    'fills started: another site': 8_120,
    'fills finished: another site': 6_004,
    'fields filled: another site': 90_000,
    'fields left: another site': 20_000,
    'applications sent': 3_310,
    interviews: 1,
    offers: 12,
    'setup reached: welcome': 1_204,
    'setup finished: welcome': 1_190,
    'setup reached: practice': 800,
    'setup finished: practice': 700,
    'setup reached: practice-done': 700,
    'resume read': 900,
    'resume skipped': 40,
    'AI connected: gemini': 300,
    'AI connected: chatgpt': 500,
    'error E301 on Workday': 40,
    'error E301': 2,
    'error E120': 42,
    'error E005 on Lever': 42,
    ...Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`error E40${String(i)}`, 1] as const),
    ),
  },
  days: {
    '2026-11-14': { reports: 3 },
    '2026-12-01': { reports: 46 },
    '2026-12-12': { reports: 46 },
    '2026-12-13': { reports: 1 },
  },
};

const EMPTY: PublicTotals = { as: 'reported by installs', total: {}, days: {} };

/** The page's words, as one line of text, without its stylesheet or tags. */
const wordsOf = (html: string) =>
  html
    .replace(/<style>[\s\S]*<\/style>/u, '')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .replace(/ ([,.])/gu, '$1');

describe('the figures', () => {
  const figures = figuresOf(TOTALS, NOW);

  it('add up every site, and keep each in SPEC 2.9’s order', () => {
    expect(figures.fills).toEqual({
      started: 38_120,
      finished: 31_004,
      filled: 490_000,
      left: 80_000,
    });
    expect(figures.sites.map(({ label }) => label)).toEqual([
      'Workday',
      'Greenhouse',
      'Lever',
      'Ashby',
      'LinkedIn',
      'Other sites',
    ]);
    expect(figures.sites.at(-1)).toEqual({
      label: 'Other sites',
      started: 8_120,
      finished: 6_004,
      filled: 90_000,
      left: 20_000,
    });
  });

  it('count each error by its code, on every site, most first', () => {
    expect(figures.errors.slice(0, 3)).toEqual([
      { label: 'E005', n: 42 },
      { label: 'E120', n: 42 },
      { label: 'E301', n: 42 },
    ]);
    expect(figures.errors).toHaveLength(13);
  });

  it('give the last 30 days oldest first, today last, with the installs that reported', () => {
    expect(figures.days).toHaveLength(30);
    expect(figures.days[0]).toEqual({ day: '2026-11-14', installs: 3 });
    expect(figures.days.at(-1)).toEqual({ day: '2026-12-13', installs: 1 });
    expect(figures.days.find(({ day }) => day === '2026-12-02')?.installs).toBe(0);
  });

  it('list setup by the names it shows, the practice run’s done screen within its run', () => {
    expect(figures.steps.map(({ label }) => label)).toEqual([
      'Welcome',
      'Your resume',
      'Your AI',
      'Your profile',
      'Answer once',
      'Pin it',
      'Practice run',
      'All set',
    ]);
    expect(figures.steps[6]).toEqual({ label: 'Practice run', reached: 800, finished: 700 });
  });

  it('list only what was counted, most first', () => {
    expect(figures.ai).toEqual([
      { label: 'ChatGPT', n: 500 },
      { label: 'Gemini', n: 300 },
    ]);
    expect(figures.browsers.map(({ label }) => label)).toEqual(['Chrome', 'Firefox', 'Edge']);
    expect(figures.systems.map(({ label }) => label)).toEqual(['macOS', 'Windows']);
    expect(figures.versions).toEqual([
      { label: '0.1.0', n: 1_180 },
      { label: 'Other versions', n: 24 },
    ]);
  });
});

describe('the numbers, as the page writes them', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1_000, '1,000'],
    [38_120, '38,120'],
    [1_234_567, '1,234,567'],
  ])('%i is "%s"', (n, words) => {
    expect(count(n)).toBe(words);
  });

  it('dates as "13 Dec"', () => {
    expect(dateOf('2026-12-13')).toBe('13 Dec');
    expect(dateOf('2027-01-05')).toBe('5 Jan');
  });

  it('escapes text, for an element or a quoted attribute', () => {
    expect(esc(`<a href="x">Q&A's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Q&amp;A&#39;s&lt;/a&gt;',
    );
  });

  it('shares as whole percentages, never rounded up, and none of nothing', () => {
    expect(shareOf(490_000, 570_000)).toBe(85);
    expect(shareOf(999, 1_000)).toBe(99);
    expect(shareOf(1, 1)).toBe(100);
    expect(shareOf(0, 0)).toBeUndefined();
  });
});

describe('the page', () => {
  const html = renderPage(figuresOf(TOTALS, NOW));
  const words = wordsOf(html);

  it('says what the numbers are, and that installs reported them', () => {
    expect(words).toContain('fillfree, by the numbers.');
    expect(html).toContain('<span class="line"><span class="highlight">numbers.</span></span>');
    expect(words).toContain(
      'They’re as installs reported them: no one checks them, and one report can only add so much.',
    );
    expect(words).toContain('updated every five minutes · days in utc');
    expect(html).toContain('<a class="json" href="/totals.json">the numbers as json</a>');
  });

  it('shows the three figures since the first report', () => {
    expect(words).toContain('38,120 fills started 31,004 finished');
    expect(words).toContain(
      '85% of fields filled 490,000 of 570,000; the rest left for the person',
    );
    expect(words).toContain('3,310 applications sent 1 interview, 12 offers');
  });

  it('draws a bar a day, each read as its day and count, the largest day’s count by its bar', () => {
    const bars = [...html.matchAll(/<li class="day" style="--share: ([\d.]+)">(.*?)<\/li>/gu)];
    expect(bars).toHaveLength(30);
    expect(bars.map(([, share]) => share)).toContain('1.000');
    // A day of none is drawn as none, and a day of one as a sliver against 46.
    expect(bars[1]?.[1]).toBe('0.000');
    expect(bars.at(-1)?.[1]).toBe('0.022');
    expect(bars[0]?.[2]).toContain('14 Nov: 3 installs');
    expect(bars[1]?.[2]).toContain('15 Nov: 0 installs');
    expect(bars.at(-1)?.[2]).toContain('13 Dec: 1 install<');
    const peaks = bars.filter(([, , inside]) => inside?.includes('class="peak"'));
    expect(peaks).toHaveLength(1);
    expect(peaks[0]?.[2]).toContain('12 Dec: 46 installs');
    expect(words).toContain('14 Nov 13 Dec');
    expect(words).toContain('96 reports in these 30 days.');
  });

  it('draws a day far below the largest as a sliver, never as none', () => {
    const days = { '2026-12-12': { reports: 1 }, '2026-12-13': { reports: 200 } };
    const page = renderPage(figuresOf({ ...EMPTY, total: { reports: 201 }, days }, NOW));
    const shares = [...page.matchAll(/--share: ([\d.]+)/gu)].map(([, share]) => share);
    expect(shares.slice(-2)).toEqual(['0.020', '1.000']);
  });

  it('gives each site and step a row, with its column’s name beside each value', () => {
    expect(words).toContain(
      'Site Fills started Finished Fields filled Left for the person Filled Workday 30,000 25,000 400,000 60,000 86%',
    );
    expect(words).toContain('Other sites 8,120 6,004 90,000 20,000 81%');
    expect(html).toContain('<td role="cell" data-label="Left for the person">60,000</td>');
    // The setup table's two counts sit near their names; the sites' table takes the width.
    expect(html).toContain('<table class="table" data-short role="table" aria-labelledby="setup">');
    expect(html).toContain('<table class="table" role="table" aria-labelledby="sites">');
    expect(words).toContain('Practice run 800 700 All set 0 0');
  });

  it('says how resumes went and which AI was connected, most first', () => {
    expect(words).toContain('Resumes: 900 read, 0 not read, 40 skipped.');
    expect(words).toContain('AI connected: ChatGPT 500, Gemini 300.');
  });

  it('lists the codes shown most, then how many more there are', () => {
    const codes = [...html.matchAll(/<span class="code">(E\d{3})<\/span>/gu)].map(([, c]) => c);
    expect(codes).toHaveLength(CODES_SHOWN);
    expect(codes.slice(0, 4)).toEqual(['E005', 'E120', 'E301', 'E400']);
    expect(words).toContain('and 3 more codes');
  });

  it('lists the reports by browser, system and version', () => {
    expect(words).toContain('By browser Chrome 900 Firefox 204 Edge 100');
    expect(words).toContain('By system macOS 604 Windows 600');
    expect(words).toContain('By version 0.1.0 1,180 Other versions 24');
  });

  it('says where the Worker’s code and the JSON are', () => {
    expect(words).toContain(
      'The Worker that adds these up keeps nothing but the counts. Its code is in fillfree’s repository, and the same numbers are at /totals.json.',
    );
    expect(html).toContain('href="https://github.com/TropicolX/fillfree/tree/main/worker"');
  });

  it('runs no script', () => {
    expect(html).not.toMatch(/<script|\son[a-z]+=/iu);
  });

  it('holds one line and its footer before any report', () => {
    const empty = renderPage(figuresOf(EMPTY, NOW));
    expect(wordsOf(empty)).toContain(
      'No reports yet. The numbers start with the first install’s report.',
    );
    expect(empty).toContain('class="foot"');
    expect(empty).not.toContain('<section');
  });

  it('shows a share of nothing as a dash, read as "none"', () => {
    const fresh = renderPage(figuresOf({ ...EMPTY, total: { reports: 1 } }, NOW));
    expect(fresh).toContain(
      '<span class="number"><span aria-hidden="true">–</span><span class="hidden">none</span></span>',
    );
    expect(wordsOf(fresh)).toContain('0 of 0 ');
    expect(wordsOf(fresh)).toContain('Errors shown Since the first report. None.');
    expect(wordsOf(fresh)).toContain('AI connected: none.');
  });
});

describe('the stylesheet', () => {
  it('takes the extension’s dark tokens when the system is dark', () => {
    expect(STYLE).not.toMatch(/^\[data-theme/mu);
    const dark = STYLE.slice(STYLE.indexOf('@media (prefers-color-scheme: dark)'));
    expect(dark).toMatch(
      /^@media \(prefers-color-scheme: dark\) \{\n:root \{\n\s+color-scheme: dark;/u,
    );
    expect(dark).toContain('--brand-ground: #1824bf;');
    // A mention of the block in a comment isn't the block.
    const mention = "/* dark is [data-theme='dark'] { } */\n:root {\n  --a: 1;\n}";
    expect(followingTheSystem(mention)).toBe(mention);
  });

  it('uses only names it defines, but the share each bar is given', () => {
    const defined = new Set([...STYLE.matchAll(/(--[\w-]+)\s*:/gu)].map(([, name]) => name));
    const used = new Set([...STYLE.matchAll(/var\(\s*(--[\w-]+)/gu)].map(([, name]) => name));
    expect([...used].filter((name) => !defined.has(name))).toEqual(['--share']);
  });

  it('asks only for fonts the Worker serves', () => {
    const asked = [...STYLE.matchAll(/url\('([^']+)'\)/gu)].map(([, path]) => path);
    expect(asked.sort()).toEqual([...FONTS.keys()].sort());
  });
});

describe('serving the page', () => {
  const PAGE = `${ORIGIN}/`;

  beforeEach(async () => {
    await env.TOTALS.prepare('DELETE FROM totals').run();
    await caches.default.delete(new Request(PAGE));
  });

  const report = () =>
    new Request(`${ORIGIN}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: '0.1.0',
        browser: 'edge',
        os: 'win',
        counts: { 'fills started: Ashby': 2 },
      }),
    });

  it('answers at the root as HTML that loads nothing but its own fonts', async () => {
    await handle(report(), env, NOW);
    const response = await handle(new Request(PAGE), env, NOW);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Content-Security-Policy')).toMatch(
      /^default-src 'none'; style-src 'unsafe-inline'; font-src 'self';/u,
    );
    expect(wordsOf(await response.text())).toContain('Ashby 2 0 0 0');
  });

  it('is kept at the edge for a while, as the JSON is', async () => {
    const first = await (await handle(new Request(PAGE), env, NOW)).text();
    expect(first).toContain('No reports yet.');
    await handle(report(), env, NOW);
    expect(await (await handle(new Request(`${PAGE}?again`), env, NOW)).text()).toBe(first);
    await caches.default.delete(new Request(PAGE));
    expect(await (await handle(new Request(PAGE), env, NOW)).text()).not.toContain('No reports');
  });

  it('is read with GET, or HEAD for its headers alone, and nothing else', async () => {
    const head = await handle(new Request(PAGE, { method: 'HEAD' }), env, NOW);
    expect(head.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(await head.text()).toBe('');
    const posted = await handle(new Request(PAGE, { method: 'POST', body: '' }), env, NOW);
    expect(posted.status).toBe(405);
    expect(posted.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('serves both fonts, each whole every time, and no other', async () => {
    for (const [path, bytes] of FONTS) {
      for (const time of ['first', 'again']) {
        const font = await handle(new Request(`${ORIGIN}${path}`), env, NOW);
        expect(font.headers.get('Content-Type')).toBe('font/woff2');
        const got = new Uint8Array(await font.arrayBuffer());
        expect(got.byteLength, `${path}, ${time}`).toBe(bytes.byteLength);
        expect(String.fromCharCode(...got.slice(0, 4))).toBe('wOF2');
      }
    }
    expect((await handle(new Request(`${ORIGIN}/fonts/other.woff2`), env, NOW)).status).toBe(404);
  });
});
