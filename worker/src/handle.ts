import { answerFont, FONTS } from './fonts';
import { versionName } from './names';
import { answerPage } from './page';
import { answerTotals } from './public';
import { readReport } from './report';

/*
 * fillfree's one server (SPEC 2.9). It takes an install's report and adds it to the day's totals,
 * and keeps nothing else: no report, and no address. It reads no header but the body's type, and
 * logs nothing. It serves the running totals for anyone to read, as JSON and as a page.
 */

export interface Env {
  readonly TOTALS: D1Database;
}

/** A report is a few kilobytes, so this is far more than one needs. */
export const MOST_BYTES = 64 * 1024;

/**
 * Reports come from the extension's own pages, which have no permission for this address, and the
 * totals are for anyone, so every answer lets any origin read it.
 */
const CORS = { 'Access-Control-Allow-Origin': '*' };

const answer = (status: number, words?: string, headers: Record<string, string> = {}) =>
  new Response(words ?? null, {
    status,
    headers: {
      ...CORS,
      ...(words === undefined ? {} : { 'Content-Type': 'text/plain; charset=utf-8' }),
      ...headers,
    },
  });

/** The day a report is added to: the Worker's, in UTC, never one the report says. */
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

const ADD = `INSERT INTO totals (day, name, n) VALUES (?1, ?2, ?3)
  ON CONFLICT (day, name) DO UPDATE SET n = n + excluded.n`;

/**
 * Takes a report: its counts, and one each under `reports` and its version (a released one, or
 * `version: other`), browser and OS, added to the day's totals together or not at all.
 */
async function take(request: Request, env: Env, now: Date): Promise<Response> {
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') {
    return answer(415, 'Send the report as application/json.');
  }
  const body = await request.arrayBuffer();
  if (body.byteLength > MOST_BYTES) return answer(413, `A report is at most ${MOST_BYTES} bytes.`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return answer(400, 'A report is JSON.');
  }
  const read = readReport(parsed);
  if ('refused' in read) return answer(400, read.refused);

  const { version, browser, os, counts } = read.report;
  const day = dayOf(now);
  const added: [string, number][] = [
    ['reports', 1],
    [versionName(version), 1],
    [`browser: ${browser}`, 1],
    [`os: ${os}`, 1],
    ...counts,
  ];
  // A batch is one transaction in D1, so a report is added whole or not at all.
  await env.TOTALS.batch(added.map(([name, n]) => env.TOTALS.prepare(ADD).bind(day, name, n)));
  return answer(204);
}

/** Answers at `/report`: a report, sent with POST, and its preflight. */
async function atReport(request: Request, env: Env, now: Date): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return answer(204, undefined, {
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    });
  }
  if (request.method !== 'POST') {
    return answer(405, 'Send a report with POST.', { Allow: 'POST, OPTIONS' });
  }
  return take(request, env, now);
}

type Read = (request: Request, env: Env, now: Date) => Promise<Response>;

/** What's read at each address, with GET or HEAD: the page, the totals as JSON, and the fonts. */
const READS = new Map<string, Read>([
  ['/', (request, env, now) => answerPage(request, env.TOTALS, now)],
  ['/totals.json', (request, env, now) => answerTotals(request, env.TOTALS, now, CORS)],
  ...[...FONTS].map(([path, bytes]): [string, Read] => [
    path,
    () => Promise.resolve(answerFont(bytes)),
  ]),
]);

/**
 * Answers a request at `now`: the day a report is added to, and the days the totals show, come
 * from it.
 */
export async function handle(request: Request, env: Env, now: Date): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/report') return atReport(request, env, now);
  const read = READS.get(pathname);
  if (read === undefined) return answer(404, 'Not found.');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return answer(405, 'Read this with GET.', { Allow: 'GET, HEAD' });
  }
  const response = await read(request, env, now);
  return request.method === 'HEAD' ? new Response(null, response) : response;
}
