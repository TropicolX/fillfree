import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../../ai/adapters/anthropic';
import type { Usage } from '../../ai/provider';
import type { PostingPart } from '../../boards/description';
import { Profile } from '../../profiles/profile';
import { closerRead, nothingHeld, READ_OUTPUT_TOKENS } from './closer-read';

/**
 * A live closer read, opt-in as the adapters' checks are: LIVE_CHECKS=1 runs it, with the key read
 * from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a command line.
 * It checks the read stays within the tokens what a read costs is worked out from.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

// Node gives each of a server's addresses 250 ms to connect before trying the next, and a slow
// first connection can run out on all of them ("fetch failed", ETIMEDOUT). The browser's fetch,
// which the extension uses, has no such limit.
setDefaultAutoSelectFamilyAttemptTimeout(2_000);

const role = (id: string, title: string, company: string, start: string, end: string | null) => ({
  id,
  title,
  company,
  location: 'Ystad',
  start,
  end,
  current: end === null,
});

/** A made-up pilot's profile, about the size of a real one. */
const PROFILE = Profile.parse({
  id: 'p',
  createdAt: 0,
  updatedAt: 0,
  name: 'Pilotage roles',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
  headline: 'Harbour pilot with eight years on the southern approaches',
  summary:
    'Harbour pilot who brings ferries and freight through busy approaches in all weathers. ' +
    'Known for calm handovers, careful passage plans and training new pilots.',
  experience: [
    {
      ...role('j1', 'Senior Harbour Pilot', 'Harbour Ferries', '2021-04', null),
      highlights: [
        'Brought about 40 ferries a week through the Ystad approach, with no incidents.',
        'Wrote the winter passage plans for the eastern channel.',
        'Trained six new pilots on AIS and radar in reduced visibility.',
      ],
    },
    {
      ...role('j2', 'Harbour Pilot', 'Northwind Freight', '2018-03', '2021-03'),
      highlights: [
        'Piloted container ships up to 300 metres through the outer harbour.',
        'Kept the pilot log and the AIS records for port inspections.',
      ],
    },
    {
      ...role('j3', 'Second Officer', 'Northwind Freight', '2015-06', '2018-02'),
      highlights: ['Planned coastal routes and kept the bridge watch on Baltic crossings.'],
    },
  ],
  education: [
    {
      id: 'e1',
      institution: 'Harbour College',
      degree: 'BSc',
      field: 'Nautical Science',
      start: '2011',
      end: '2015',
    },
  ],
  skills: [
    'Route planning',
    'AIS',
    'Radar',
    'ECDIS',
    'Bridge resource management',
    'Ship handling',
  ].map((name, at) => ({ id: `s${String(at)}`, name })),
  certifications: [{ id: 'c1', name: 'Pilot licence, class A', issuer: 'Maritime Authority' }],
  languages: [
    { id: 'l1', name: 'Swedish', proficiency: 'Native' },
    { id: 'l2', name: 'English', proficiency: 'Fluent' },
  ],
});

/** A made-up posting of about the length of a real one. */
const PARTS: PostingPart[] = [
  {
    headings: [],
    lines: [
      'Practice Studio runs the pilot boats and harbour pilots for three ports on the southern coast. ' +
        'We bring around 9,000 ships a year safely in and out, day and night, in every season.',
      'We are looking for a Harbour Pilot to join the eastern station, working a rota of seven days on ' +
        'and seven days off.',
    ],
  },
  {
    headings: ['What you’ll do'],
    lines: [
      'Board inbound and outbound ships from the pilot boat and take them through the approach.',
      'Plan each passage with the master, using ECDIS, AIS and radar.',
      'Handle ships of up to 250 metres in the inner harbour, with and without tugs.',
      'Keep the pilotage log and report anything unusual to the station manager.',
      'Help train new pilots and keep your own certificates current.',
    ],
    items: [0, 1, 2, 3, 4],
  },
  {
    headings: ['What you’ll bring'],
    lines: [
      'At least 5 years as a harbour pilot or 8 years as a deck officer.',
      'A valid pilot licence, or the experience to gain one within 12 months.',
      'Confident ship handling in confined waters and poor visibility.',
      'Good English; Danish or Norwegian is a plus.',
      'A calm head and clear communication on the bridge.',
    ],
    items: [0, 1, 2, 3, 4],
  },
  {
    headings: ['Nice to have'],
    lines: [
      'Experience with tug-assisted berthing of large tankers.',
      'A Master Mariner certificate.',
      'Experience teaching or mentoring.',
    ],
    items: [0, 1, 2],
  },
  {
    headings: ['What we offer'],
    lines: [
      'A permanent role with a pension, health cover and paid training.',
      'A station house near the harbour for each week on.',
      'Practice Studio is an equal opportunity employer.',
    ],
  },
];

describe.runIf(key)('a closer read, live', () => {
  it('holds up, within the tokens its price is worked out from', { timeout: 180_000 }, async () => {
    const claude = anthropic({ id: 'live', apiKey: key ?? '' });
    let usage: Usage | undefined;
    let estimate = 0;
    const read = await closerRead(
      { parts: PARTS, profile: PROFILE, now: new Date('2026-12-11T12:00:00Z') },
      async (task) => {
        estimate = task.needs.inputTokens ?? 0;
        const answer = await task.run(claude);
        usage = answer.usage;
        return answer.value;
      },
    );
    expect(nothingHeld(read)).toBe(false);
    expect(read.fits.length).toBeGreaterThan(0);
    expect(usage?.inputTokens).toBeLessThanOrEqual(estimate);
    expect(usage?.outputTokens).toBeLessThanOrEqual(READ_OUTPUT_TOKENS);
  });
});
