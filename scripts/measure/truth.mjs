// Which job system each company in the public hiring threads really uses, by opening its own site.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const UA = 'job-board-research/1.0';
const HN = 'https://hn.algolia.com/api/v1';
const json = async (at) => (await fetch(at, { headers: { 'user-agent': UA } })).json();

/** The six newest hiring threads' posts. */
async function posts() {
  const { hits } = await json(`${HN}/search_by_date?tags=story,author_whoishiring&hitsPerPage=40`);
  const threads = hits.filter(({ title }) => /who is hiring\?/i.test(title)).slice(0, 6);
  const all = [];
  for (const { objectID, title } of threads) {
    const { children } = await json(`${HN}/items/${objectID}`);
    all.push(...children.filter(({ text }) => text).map(({ text }) => text));
    console.log(title, children.length);
  }
  return all;
}

const NOT_OWN = /(^|\.)(ycombinator|github|youtube|youtu|x|twitter|medium|techcrunch|wikipedia|bloomberg|forbes|nytimes|google|calendly|cal|apple|goo|bit|wsj|reuters|cnbc|arxiv|substack|discord|loom|linkedin|wellfound|notion|typeform|tally|airtable|forms)\.(com|org|be|gl|ly|gg|site|so)$/;
const SYSTEMS = [
  ['greenhouse', /(^|\.)greenhouse\.io$/], ['lever', /(^|\.)lever\.co$/], ['ashby', /(^|\.)ashbyhq\.com$/],
  ['workable', /(^|\.)workable\.com$/], ['recruitee', /(^|\.)recruitee\.com$/], ['teamtailor', /(^|\.)teamtailor(-cdn)?\.com$/],
  ['personio', /(^|\.)personio\.(de|com)$/], ['bamboohr', /(^|\.)bamboohr\.com$/], ['jazzhr', /(^|\.)(applytojob|jazz)\.(com|co)$/],
  ['gem', /^(jobs|api)\.gem\.com$/], ['rippling', /(^|\.)rippling(-ats)?\.com$/], ['smartrecruiters', /(^|\.)smartrecruiters\.com$/],
  ['workday', /(^|\.)myworkday(jobs|site)\.com$/], ['icims', /(^|\.)icims\.com$/], ['breezy', /(^|\.)breezy\.hr$/],
  ['pinpoint', /(^|\.)pinpointhq\.com$/], ['comeet', /(^|\.)comeet\.(com?)$/], ['jobvite', /(^|\.)jobvite\.com$/],
  ['ukg', /(^|\.)(ultipro|ukg)\.com$/], ['paylocity', /(^|\.)paylocity\.com$/], ['adp', /(^|\.)adp\.com$/],
  ['paycom', /(^|\.)paycomonline\.(com|net)$/], ['successfactors', /(^|\.)successfactors\.(com|eu)$/], ['oracle', /(^|\.)oraclecloud\.com$/],
  ['taleo', /(^|\.)taleo\.net$/], ['avature', /(^|\.)avature\.net$/], ['hibob', /(^|\.)hibob\.com$/], ['softgarden', /(^|\.)softgarden\.(io|de)$/],
  ['join', /(^|\.)join\.com$/], ['factorial', /(^|\.)factorialhr\.[a-z.]+$/], ['traffit', /(^|\.)traffit\.com$/], ['dover', /(^|\.)dover\.(com|io)$/],
  ['eightfold', /(^|\.)eightfold\.ai$/], ['phenom', /(^|\.)phenompeople\.com$/], ['zoho', /(^|\.)zohorecruit\.[a-z.]+$/], ['manatal', /(^|\.)careers-page\.com$/],
  ['wellfound', /(^|\.)(wellfound|angel)\.(com|co)$/], ['yc', /(^|\.)(workatastartup|ycombinator)\.com$/], ['homerun', /(^|\.)homerun\.(co|hr)$/],
  ['polymer', /(^|\.)polymer\.co$/], ['wttj', /(^|\.)welcome(kit|tothejungle)\.(co|com)$/], ['notion', /(^|\.)notion\.(site|so)$/],
  ['linkedin', /(^|\.)linkedin\.com$/], ['form', /(^|\.)(typeform|tally|airtable|forms|jotform|fillout)\.(com|so|gle)$/], ['kula', /(^|\.)kula\.ai$/],
  ['gohire', /(^|\.)gohire\.io$/], ['trakstar', /(^|\.)trakstar\.com$/], ['csod', /(^|\.)csod\.com$/], ['deel', /(^|\.)deel\.com$/], ['careerpuck', /(^|\.)careerpuck\.com$/], ['consider', /(^|\.)consider\.(co|com)$/], ['getro', /(^|\.)getro\.com$/],
];
const systemAt = (address) => {
  try {
    const { hostname } = new URL(address);
    return SYSTEMS.find(([, at]) => at.test(hostname))?.[0];
  } catch {
    return undefined;
  }
};
const CAREERS = /\/(careers?|jobs?|join(-us)?|work-with-us|hiring|open-(roles|positions)|vacanc\w+|positions|opportunities|karriere|company\/careers)(\/|$|\?|#)/i;
const SAYS = /^\W*(careers?|jobs?|join( us| our team)?|work (with|at|for) .{0,20}|we['’]re hiring.*|open (roles|positions)|vacancies|hiring)\W*(\d+)?\W*$/i;

const sites = new Map();
for (const text of await posts()) {
  const plain = text.replaceAll('&#x2F;', '/').replaceAll('&#x27;', "'").replaceAll('&amp;', '&');
  for (const [, address] of plain.matchAll(/href="([^"]+)"/g)) {
    if (!URL.canParse(address)) continue;
    const host = new URL(address).hostname.replace(/^www\./, '');
    if (NOT_OWN.test(host) || systemAt(address) !== undefined) continue;
    const name = plain.split('<p>')[0].replace(/<[^>]+>/g, ' ').split('|')[0].trim().slice(0, 60);
    const its = sites.get(host) ?? { host, name, at: [] };
    its.at.push(address);
    sites.set(host, its);
  }
}
const only = Number(process.env.N ?? 1e9);
const all = [...sites.values()].slice(0, only);
console.log('sites', sites.size);

async function allows(address) {
  try {
    const answer = await fetch(new URL('/robots.txt', address), { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) return true;
    const text = await answer.text();
    let mine = false;
    const rules = [];
    for (const line of text.split('\n')) {
      const [, key = '', value = ''] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line) ?? [];
      if (/^user-agent$/i.test(key)) mine = value.trim() === '*';
      else if (mine && /^disallow$/i.test(key) && value.trim() !== '') rules.push(value.trim());
    }
    const { pathname } = new URL(address);
    return !rules.some((rule) => !rule.includes('*') && pathname.startsWith(rule));
  } catch {
    return true;
  }
}

const browser = await chromium.launch();
async function look({ host, name, at }) {
  const res = { host, name, given: at[0], pages: [], systems: {}, posting: 0, jobLinks: [], none: false, err: null };
  const context = await browser.newContext({ locale: 'en-US' });
  await context.route('**/*', (route) =>
    ['image', 'font', 'media'].includes(route.request().resourceType()) ? route.abort() : route.continue(),
  );
  const page = await context.newPage();
  const saw = (address, how) => {
    const system = systemAt(address);
    if (system === undefined) return;
    const its = (res.systems[system] ??= []);
    if (its.length < 6 && !its.some(([one]) => one === address)) its.push([address.slice(0, 200), how]);
  };
  page.on('request', (request) => saw(request.url(), request.isNavigationRequest() ? 'frame' : 'asked'));
  const read = async (address) => {
    if (!(await allows(address))) {
      res.err ??= 'robots';
      return [];
    }
    await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    await page.waitForTimeout(1_000);
    res.pages.push(page.url());
    const links = [];
    for (const frame of page.frames()) {
      const found = await frame
        .evaluate(() => ({
          links: [...document.querySelectorAll('a[href]')].slice(0, 3000).map((a) => [a.href, (a.textContent ?? '').trim().slice(0, 80)]),
          posting: [...document.querySelectorAll('script[type="application/ld+json"]')].filter((s) => /"JobPosting"/.test(s.textContent ?? '')).length,
          none: /no (open|current|available) (roles|positions|jobs|openings|vacancies)|not (currently )?hiring|no openings/i.test(document.body?.innerText ?? ''),
        }))
        .catch(() => ({ links: [], posting: 0, none: false }));
      links.push(...found.links);
      res.posting += found.posting;
      res.none ||= found.none;
    }
    for (const [href] of links) saw(href, 'link');
    if (CAREERS.test(new URL(page.url()).pathname + '/')) {
      const under = links.filter(([href]) => {
        if (!URL.canParse(href)) return false;
        const { hostname, pathname } = new URL(href);
        return hostname.endsWith(host.split('.').slice(-2).join('.')) && /\/(careers?|jobs?|positions?|roles?|openings?|vacanc\w+|opportunities)\/[^/]{4,}/i.test(pathname);
      });
      for (const one of under) if (res.jobLinks.length < 8 && !res.jobLinks.some(([href]) => href === one[0])) res.jobLinks.push(one);
    }
    return links;
  };
  const isBoard = () => Object.keys(res.systems).some((one) => !['linkedin', 'form', 'yc', 'notion', 'deel', 'wellfound', 'getro', 'consider'].includes(one));
  try {
    const first = [...at].sort((a, b) => Number(CAREERS.test(b)) - Number(CAREERS.test(a)) || a.length - b.length)[0];
    let links = await read(first);
    for (let more = 0; more < 2 && !isBoard(); more += 1) {
      const next = links.find(([href, says]) => /^https?:/.test(href) && !res.pages.includes(href) && (SAYS.test(says) || CAREERS.test(new URL(href).pathname + '/')) && systemAt(href) === undefined);
      const guess = more === 0 && !CAREERS.test(res.pages[0] ?? '') ? `https://${new URL(res.pages[0] ?? first).hostname}/careers` : undefined;
      const to = next?.[0] ?? guess;
      if (to === undefined) break;
      links = await read(to);
    }
  } catch (error) {
    res.err = String(error).slice(0, 120);
  }
  await context.close().catch(() => undefined);
  return res;
}

const out = [];
const queue = all.values();
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (const site of queue) {
      const done = await Promise.race([look(site), new Promise((resolve) => setTimeout(resolve, 120_000, { host: site.host, name: site.name, pages: [], systems: {}, err: 'took too long' }))]);
      out.push(done);
      if (out.length % 50 === 0) console.log(out.length, new Date().toISOString());
    }
  }),
);
writeFileSync('truth.json', JSON.stringify(out));
const tally = {};
for (const { systems } of out) for (const one of Object.keys(systems)) tally[one] = (tally[one] ?? 0) + 1;
console.log(JSON.stringify(Object.entries(tally).sort((a, b) => b[1] - a[1])));
console.log('read', out.filter(({ pages }) => pages.length > 0).length, 'of', out.length);
process.exit(0);
