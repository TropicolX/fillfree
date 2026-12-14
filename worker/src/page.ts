import { figuresOf, type Figures, type Row } from './figures';
import { fromEdge, readTotals } from './public';
import { STYLE } from './style';

/*
 * The public totals as a page (SPEC 2.9), for someone checking a figure quoted about fillfree: what
 * it counts, over what time, and how far to trust it. The page is drawn here, whole, with no script:
 * the extension's design tokens and typefaces, and light or dark as the system is.
 */

const REPOSITORY = 'https://github.com/TropicolX/fillfree';
const WORKER_CODE = `${REPOSITORY}/tree/main/worker`;

const LEAD =
  'Each install sends its own counts once a day, and these are their sums. They name no person, ' +
  'job or company. They’re as installs reported them: no one checks them, and one report can ' +
  'only add so much.';

/** The codes "Errors shown" lists before "and N more codes". */
export const CODES_SHOWN = 10;

/** The least a day with any count is drawn at, against the largest day, so it never vanishes. */
const LEAST_SHARE = 0.02;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text, safe in an element or a quoted attribute. */
export const esc = (text: string) => text.replace(/[&<>"']/gu, (c) => ESCAPES[c] ?? c);

/** A count with a comma between thousands: "38,120". */
export const count = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/gu, ',');

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** A day as the page shows it: "13 Dec". */
export const dateOf = (day: string) =>
  `${String(Number(day.slice(8, 10)))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''}`;

/**
 * A share as a whole percentage, never rounded up to one it didn't reach; undefined when there's
 * nothing to share.
 */
export const shareOf = (part: number, all: number) =>
  all === 0 ? undefined : Math.floor((part / all) * 100);

/** A share, or a dash read as "none". */
const percent = (part: number, all: number) => {
  const share = shareOf(part, all);
  return share === undefined
    ? '<span aria-hidden="true">–</span><span class="hidden">none</span>'
    : `${String(share)}%`;
};

/** Parts of the page, one after another. */
const join = (...parts: readonly string[]) => parts.join('');

const section = (id: string, title: string, note: string | undefined, body: string) =>
  `<section class="section" aria-labelledby="${id}"><h2 id="${id}">${title}</h2>` +
  `${note === undefined ? '' : `<p class="note">${note}</p>`}${body}</section>`;

const figure = (number: string, words: string, detail: string) =>
  `<li><span class="number">${number}</span> <span class="words">${words}</span> ` +
  `<span class="detail">${detail}</span></li>`;

function sinceTheFirst({ fills, sent, interviews, offers }: Figures) {
  const fields = fills.filled + fills.left;
  const rest = fills.left > 0 ? '; the rest left for the person' : '';
  const results = `${plural(interviews, 'interview', 'interviews')}, ${plural(offers, 'offer', 'offers')}`;
  const figures = join(
    figure(count(fills.started), 'fills started', `${count(fills.finished)} finished`),
    figure(
      percent(fills.filled, fields),
      'of fields filled',
      `${count(fills.filled)} of ${count(fields)}${rest}`,
    ),
    figure(count(sent), 'applications sent', results),
  );
  return section(
    'since',
    'Since the first report',
    undefined,
    `<ul class="figures">${figures}</ul>`,
  );
}

function lastDays({ days }: Figures) {
  const most = Math.max(0, ...days.map(({ installs }) => installs));
  // The latest of the largest days carries the count, as the one nearest today.
  const peak = most === 0 ? -1 : days.findLastIndex(({ installs }) => installs === most);
  const bars = days.map(({ day, installs }, i) => {
    const share = installs === 0 ? 0 : Math.max(installs / most, LEAST_SHARE);
    return join(
      `<li class="day" style="--share: ${share.toFixed(3)}">`,
      `<span class="hidden">${dateOf(day)}: ${plural(installs, 'install', 'installs')}</span>`,
      i === peak ? `<span class="peak" aria-hidden="true">${count(installs)}</span>` : '',
      '</li>',
    );
  });
  const reports = days.reduce((all, { installs }) => all + installs, 0);
  const first = days[0]?.day ?? '';
  const today = days.at(-1)?.day ?? '';
  return section(
    'days',
    'The last 30 days',
    undefined,
    join(
      '<p class="chartTitle" id="installs">Installs that reported, each day</p>',
      `<ol class="bars" aria-labelledby="installs">${bars.join('')}</ol>`,
      `<p class="axis" aria-hidden="true"><span>${dateOf(first)}</span><span>${dateOf(today)}</span></p>`,
      `<p class="sum">${plural(reports, 'report', 'reports')} in these 30 days.</p>`,
    ),
  );
}

/**
 * A table whose rows narrow screens draw as blocks. The roles are the elements' own, said again
 * because some browsers drop a table's meaning once its rows aren't drawn as a table.
 */
function table(
  id: string,
  columns: readonly string[],
  rows: readonly (readonly string[])[],
  short = false,
) {
  const head = columns.map((name) => `<th scope="col" role="columnheader">${name}</th>`).join('');
  const body = rows.map(([label = '', ...cells]) => {
    const values = cells.map(
      (cell, i) => `<td role="cell" data-label="${columns[i + 1] ?? ''}">${cell}</td>`,
    );
    return `<tr role="row"><th scope="row" role="rowheader">${esc(label)}</th>${values.join('')}</tr>`;
  });
  return join(
    `<table class="table"${short ? ' data-short' : ''} role="table" aria-labelledby="${id}">`,
    `<thead role="rowgroup"><tr role="row">${head}</tr></thead>`,
    `<tbody role="rowgroup">${body.join('')}</tbody></table>`,
  );
}

const bySite = ({ sites }: Figures) =>
  section(
    'sites',
    'By site',
    'Since the first report.',
    table(
      'sites',
      ['Site', 'Fills started', 'Finished', 'Fields filled', 'Left for the person', 'Filled'],
      sites.map(({ label, started, finished, filled, left }) => [
        label,
        count(started),
        count(finished),
        count(filled),
        count(left),
        percent(filled, filled + left),
      ]),
    ),
  );

const listed = (rows: readonly Row[]) =>
  rows.map(({ label, n }) => `${esc(label)} ${count(n)}`).join(', ');

const setup = ({ steps, resumes, ai }: Figures) =>
  section(
    'setup',
    'Setup',
    undefined,
    join(
      table(
        'setup',
        ['Step', 'Reached', 'Finished'],
        steps.map(({ label, reached, finished }) => [label, count(reached), count(finished)]),
        true,
      ),
      '<div class="lines">',
      `<p>Resumes: ${count(resumes.read)} read, ${count(resumes.notRead)} not read, `,
      `${count(resumes.skipped)} skipped.</p>`,
      `<p>AI connected: ${ai.length === 0 ? 'none' : listed(ai)}.</p>`,
      '</div>',
    ),
  );

const pair = ({ label, n }: Row, kind?: string) =>
  join(
    `<li><span${kind === undefined ? '' : ` class="${kind}"`}>${esc(label)}</span>`,
    `<span>${count(n)}</span></li>`,
  );

function errorsShown({ errors }: Figures) {
  const more = errors.length - CODES_SHOWN;
  const codes = errors
    .slice(0, CODES_SHOWN)
    .map((row) => pair(row, 'code'))
    .join('');
  return section(
    'errors',
    'Errors shown',
    'Since the first report.',
    errors.length === 0
      ? '<div class="lines"><p>None.</p></div>'
      : join(
          `<ol class="codes">${codes}</ol>`,
          more > 0 ? `<p class="more">and ${plural(more, 'more code', 'more codes')}</p>` : '',
        ),
  );
}

const short = (title: string, rows: readonly Row[]) =>
  `<div><h3>${title}</h3><ul class="pairs">${rows.map((row) => pair(row)).join('')}</ul></div>`;

const browsersAndSystems = ({ browsers, systems, versions }: Figures) =>
  section(
    'systems',
    'Browsers and systems',
    'Reports from each, since the first.',
    join(
      '<div class="lists">',
      short('By browser', browsers),
      short('By system', systems),
      short('By version', versions),
      '</div>',
    ),
  );

/** The mark, a filled form field, drawn as the extension's logo draws it. */
const MARK = join(
  '<svg class="mark" viewBox="0 0 40 40" aria-hidden="true">',
  '<rect class="markField" x="3" y="11" width="34" height="18" rx="6"/>',
  '<rect class="markFill" x="7" y="15" width="19" height="10" rx="3"/>',
  '<rect class="markCaret" x="28.5" y="13.5" width="2.6" height="13" rx="1.3"/></svg>',
);

const FOOT = join(
  '<footer class="foot"><p>The Worker that adds these up keeps nothing but the counts. Its code ',
  `is in <a href="${WORKER_CODE}">fillfree’s repository</a>, and the same numbers are at `,
  '<a href="/totals.json">/totals.json</a>.</p></footer>',
);

/** The page, whole, for `figures`. */
export function renderPage(figures: Figures): string {
  const panel =
    figures.reports === 0
      ? '<p class="empty">No reports yet. The numbers start with the first install’s report.</p>'
      : [sinceTheFirst, lastDays, bySite, setup, errorsShown, browsersAndSystems]
          .map((part) => part(figures))
          .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>fillfree, by the numbers</title>
<meta name="description" content="${esc(LEAD)}">
<link rel="preload" href="/fonts/display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/text.woff2" as="font" type="font/woff2" crossorigin>
<style>${STYLE}</style>
</head>
<body>
<header class="ground" data-surface="brand">
<div class="column">
<div class="top">
<a class="home" href="${REPOSITORY}">${MARK}fillfree</a>
<a class="json" href="/totals.json">the numbers as json</a>
</div>
<h1 class="headline"><span class="line">fillfree, by the</span> <span class="line"><span class="highlight">numbers.</span></span></h1>
<p class="lead">${esc(LEAD)}</p>
<p class="tag">updated every five minutes · days in utc</p>
</div>
</header>
<main class="column panel">${panel}${FOOT}</main>
</body>
</html>
`;
}

/** The page's headers: it runs no script, and loads only its own fonts. */
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; " +
    "form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** The page, from the edge's cache where it has it. */
export const answerPage = (request: Request, db: D1Database, now: Date): Promise<Response> =>
  fromEdge(request, PAGE_HEADERS, async () =>
    renderPage(figuresOf(await readTotals(db, now), now)),
  );
