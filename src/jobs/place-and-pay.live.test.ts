import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import type { JobOnPage } from '../page/posting/job';
import type { Pay } from './facts';
import { withPlaceAndPay } from './place-and-pay';

/**
 * A live read of the place and pay in made-up postings, opt-in as the adapters' checks are:
 * LIVE_CHECKS=1 runs it, with the key read from LIVE_ENV_FILE (or .env at the repo root). The key
 * is never printed or put on a command line. Each posting's place and pay, as code keeps them.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

// As the closer read's live check: a slow first connection can run out on Node's 250 ms a server.
setDefaultAutoSelectFamilyAttemptTimeout(2_000);

const posting = (...lines: string[]): JobOnPage => ({
  title: 'Second Officer',
  company: '',
  place: '',
  facts: {},
  parts: [{ headings: [], lines }],
  from: 'page',
});

const POSTINGS: { name: string; job: JobOnPage; place: RegExp | ''; pay?: Pay }[] = [
  {
    name: 'a place and a range in euros',
    job: posting(
      'Brightwater Ports is looking for a second officer for its harbour ferries.',
      'Based in Rotterdam, Netherlands, on a rota of four days on and four off.',
      'Salary: €60.000 – €70.000 per year, with 30 days of leave.',
    ),
    place: /^Rotterdam/,
    pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' },
  },
  {
    name: 'remote in a country, a range with no span',
    job: posting(
      'Northwind Freight plans routes for coastal freight across the North Sea.',
      'This role is fully remote, open to anyone living in the UK.',
      'We pay £45,000 to £52,000, reviewed every spring.',
    ),
    place: /UK/,
    pay: { currency: 'GBP', min: 45_000, max: 52_000, per: 'year' },
  },
  {
    name: 'one office of several, and no pay',
    job: posting(
      'Harbourline has offices in Leeds, Bristol and Glasgow.',
      'This role sits in our Leeds office, with a day a week at home.',
      'We offer a pension, private healthcare and a cycle scheme.',
    ),
    place: /^Leeds/,
  },
  {
    name: 'an hourly rate',
    job: posting(
      'Island Lines needs deckhands for the summer season.',
      'Location: Tacoma, WA.',
      'Pay: $24.50 an hour, plus overtime after 40 hours.',
    ),
    place: /^Tacoma/,
    pay: { currency: 'USD', min: 24.5, max: 24.5, per: 'hour' },
  },
  {
    name: 'neither',
    job: posting(
      'Practice Studio builds tools for harbour pilots.',
      'You will plan passages and train new pilots on the simulator.',
    ),
    place: '',
  },
];

describe.runIf(key)('the place and pay their AI reads, live', () => {
  for (const model of [undefined, 'claude-haiku-5-5']) {
    for (const { name, job, place, pay } of POSTINGS) {
      it(`${model ?? 'the default model'}: ${name}`, { timeout: 120_000 }, async () => {
        const claude = anthropic({ id: 'live', apiKey: key ?? '', ...(model ? { model } : {}) });
        const read = await withPlaceAndPay(job, async (task) => (await task.run(claude)).value);
        if (place === '') expect(read.place).toBe('');
        else expect(read.place).toMatch(place);
        expect(read.facts.pay).toEqual(pay);
      });
    }
  }
});
