// Reads the registers of employers licensed to sponsor a visa into a folder's `registers.json`.
//
// Run: pnpm jobs:registers <folder>
// The UK's changes every working day and the Netherlands' every month, so each is read once a day at
// most. One that can't be read, or that suddenly has almost no one on it, is kept as it was.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { rowsOf } from '../../src/app/applications/csv-table';
import { plainWords } from '../../src/feed/plain-words';
import { REGISTERS } from '../../src/job-board/job';
import { ASKED_BY } from './ask';
import { writeWhole } from './kept-files';

/** Each country's register: when it was read, and the employers on it by their names there. */
export const Registers = z.partialRecord(
  z.enum(REGISTERS),
  z.object({ readAt: z.number(), names: z.array(z.string()) }),
);
export type Registers = z.infer<typeof Registers>;

const A_DAY = 24 * 60 * 60 * 1000;
/** Fewer than this on a register isn't one: its page has changed. */
const FEWEST = 1000;
/** How long a register has to come, in milliseconds: the UK's is 11 MB. */
const ANSWER_WAIT = 120_000;

const UK =
  'https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers';
const NETHERLANDS =
  'https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants';

/** The files a page on GOV.UK has, by its own index. */
const Page = z.object({
  details: z.object({
    attachments: z.array(z.object({ url: z.string(), content_type: z.string().optional() })),
  }),
});

/** What an address answers, or an error where it doesn't. */
export async function ask(address: string, send: typeof fetch): Promise<Response> {
  const answer = await send(address, {
    headers: { 'user-agent': ASKED_BY },
    signal: AbortSignal.timeout(ANSWER_WAIT),
  });
  if (!answer.ok) throw new Error(`HTTP ${String(answer.status)}`);
  return answer;
}

/**
 * The UK's: a file with an employer's row for each kind of visa it can sponsor. Only skilled workers'
 * is a job like these, and one rated B can sponsor nobody new.
 */
async function inUk(send: typeof fetch): Promise<string[]> {
  const page = Page.parse(await (await ask(UK, send)).json());
  const file = page.details.attachments.find((one) => one.content_type === 'text/csv');
  if (file === undefined) throw new Error('its page has no CSV');
  const [head = [], ...rows] = rowsOf(await (await ask(file.url, send)).text(), ',');
  const at = (name: string) => head.findIndex((one) => one.trim() === name);
  const [name, rating, route] = [at('Organisation Name'), at('Type & Rating'), at('Route')];
  return rows
    .filter((row) => row[route]?.trim() === 'Skilled Worker' && /\(A\b/.test(row[rating] ?? ''))
    .map((row) => row[name] ?? '');
}

/** The Netherlands': a page with a row for each employer recognised for skilled migrants. */
async function inNetherlands(send: typeof fetch): Promise<string[]> {
  const page = await (await ask(NETHERLANDS, send)).text();
  return [...page.matchAll(/<th scope="row">(.*?)<\/th>/gs)].map(([, name = '']) =>
    plainWords(name),
  );
}

const READ: Readonly<Record<keyof Registers, (send: typeof fetch) => Promise<string[]>>> = {
  GB: inUk,
  NL: inNetherlands,
};

/** A folder's registers, or none where it has none yet. */
export function readRegisters(folder: string): Registers {
  const at = join(folder, 'registers.json');
  return existsSync(at) ? Registers.parse(JSON.parse(readFileSync(at, 'utf8'))) : {};
}

/** Reads each register that's a day old or more, and says how many are on it. */
export async function refreshRegisters(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
  now = Date.now(),
): Promise<void> {
  const registers = readRegisters(folder);
  for (const country of REGISTERS) {
    if (now - (registers[country]?.readAt ?? 0) < A_DAY) continue;
    try {
      const once = [...new Set((await READ[country](send)).map((name) => name.trim()))];
      if (once.length < FEWEST) throw new Error(`only ${String(once.length)} on it`);
      registers[country] = { readAt: now, names: once };
      writeWhole(join(folder, 'registers.json'), registers);
      say(`${country}: ${String(once.length)} licensed to sponsor`);
    } catch (error) {
      say(`${country}: not read, ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It gets registers.json.');
    process.exit(2);
  }
  await refreshRegisters(folder, (line) => {
    console.log(line);
  });
}
