import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readRegisters, refreshRegisters } from './registers';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const HOUR = 60 * 60 * 1000;
const FILE = 'https://assets.example/register.csv';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** As many made-up employers as a register has at least. */
const many = Array.from({ length: 1000 }, (_, at) => `Kelpline ${String(at)}`);
const HEAD = 'Organisation Name,Town/City,County,Type & Rating,Route';
const skilled = (name: string) => `${name},Leeds,,Worker (A rating),Skilled Worker`;
const uk = (...rows: string[]) => [HEAD, ...many.map(skilled), ...rows, ''].join('\r\n');
const dutch = (...names: string[]) =>
  [...many, ...names]
    .map((name) => `<tr><th scope="row">${name}</th><td>12345678</td></tr>`)
    .join('');

/** The two governments' sites, with these registers on them, or "down". */
function sites({ csv = uk(), page = dutch() }: { csv?: string; page?: string }) {
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    const { href, hostname } = new URL(new Request(input).url);
    asked.push(hostname);
    if (hostname === 'www.gov.uk') {
      const attachments = [
        // As GOV.UK gives a page of notes: by its path alone.
        { url: '/government/publications/notes' },
        { url: FILE, content_type: 'text/csv' },
      ];
      return Promise.resolve(Response.json({ details: { attachments } }));
    }
    const text = href === FILE ? csv : page;
    return Promise.resolve(new Response(text, { status: text === 'down' ? 503 : 200 }));
  };
  return { send, asked };
}

/** Reads what's due, and gives each line it says. */
async function refresh(send: typeof fetch, now = NOW) {
  const said: string[] = [];
  await refreshRegisters(folder, (line) => said.push(line), send, now);
  return said;
}
const beyondMany = (country: 'GB' | 'NL') =>
  readRegisters(folder)[country]?.names.filter((name) => !many.includes(name));

describe('the registers of licensed sponsors', () => {
  it('have each employer once that can sponsor a skilled worker in the UK', async () => {
    const { send } = sites({
      csv: uk(
        '"Pike, Harrow & Sons Ltd",York,,Worker (A rating),Skilled Worker',
        'Harbour Ferries Ltd,Hull,,Worker (A rating),Global Business Mobility: Graduate Trainee',
        'Harbour Ferries Ltd,Hull,,Worker (A rating),Skilled Worker',
        ' Harbour Ferries Ltd,Leith,,Worker (A rating),Skilled Worker',
        'Kestrel Bay Ltd,Leith,,Worker (A (Premium)),Skilled Worker',
        'Pellworm Ltd,Leith,,Worker (A rating),Skilled Worker ',
        'Tidewater Ltd,Hull,,Worker (B rating),Skilled Worker',
        'Brightwater Choir,Hull,,Temporary Worker (A rating),Creative Worker',
      ),
    });
    expect(await refresh(send)).toContain('GB: 1004 licensed to sponsor');
    expect(beyondMany('GB')).toEqual([
      'Pike, Harrow & Sons Ltd',
      'Harbour Ferries Ltd',
      'Kestrel Bay Ltd',
      'Pellworm Ltd',
    ]);
  });

  it('have each employer the Dutch page lists, as it’s written there', async () => {
    const { send } = sites({ page: dutch('Pike &amp; Harrow B.V.', '"Kelp" N.V.') });
    expect(await refresh(send)).toContain('NL: 1002 licensed to sponsor');
    expect(beyondMany('NL')).toEqual(['Pike & Harrow B.V.', '"Kelp" N.V.']);
  });

  it('are each read once a day at most', async () => {
    const { send, asked } = sites({});
    await refresh(send);
    expect(asked).toEqual(['www.gov.uk', 'assets.example', 'ind.nl']);
    expect(await refresh(send, NOW + 23 * HOUR)).toEqual([]);
    expect(asked).toHaveLength(3);
    expect(await refresh(send, NOW + 24 * HOUR)).toHaveLength(2);
    expect(readRegisters(folder).GB?.readAt).toBe(NOW + 24 * HOUR);
  });

  it('are kept as they were where one can’t be read, and the other is read all the same', async () => {
    await refresh(sites({}).send);
    const later = NOW + 25 * HOUR;
    const said = await refresh(sites({ csv: 'down', page: dutch('Tidewater B.V.') }).send, later);
    expect(said).toEqual(['GB: not read, HTTP 503', 'NL: 1001 licensed to sponsor']);
    expect(readRegisters(folder).GB).toMatchObject({ readAt: NOW });
    expect(readRegisters(folder).GB?.names).toHaveLength(1000);
    expect(beyondMany('NL')).toEqual(['Tidewater B.V.']);
  });

  it('are kept as they were where a page has changed and names almost no one', async () => {
    await refresh(sites({}).send);
    const { send } = sites({
      csv: uk().replace('Route', 'Visa'),
      page: '<th scope="row">Tidewater B.V.</th>',
    });
    expect(await refresh(send, NOW + 25 * HOUR)).toEqual([
      'GB: not read, only 0 on it',
      'NL: not read, only 1 on it',
    ]);
    expect(readRegisters(folder).NL?.names).toHaveLength(1000);
  });

  it('are none in a folder that has none, and an error where they can’t be read back', () => {
    expect(readRegisters(folder)).toEqual({});
    writeFileSync(join(folder, 'registers.json'), '{"GB":[]}');
    expect(() => readRegisters(folder)).toThrow();
  });
});
