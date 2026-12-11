import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import { runTask } from '../ai/run-task';
import { Profile } from '../profiles/profile';
import { picksTask, type ClosedAsked } from './picks';

/**
 * Their AI's picks for a page's closed questions, from a real model: run with LIVE_CHECKS=1 and an
 * Anthropic key in LIVE_ENV_FILE (or the repo's .env). Skipped otherwise.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

/** A made-up deck officer's resume. */
const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  contact: { location: { city: 'Bergen', country: 'Norway' } },
  experience: [
    {
      id: 'x1',
      title: 'Deck Officer',
      company: 'Harbour Ferries',
      start: '2019-03',
      current: true,
    },
    { id: 'x2', title: 'Deckhand', company: 'Coastal Crossings', start: '2016-06', end: '2019-02' },
  ],
  education: [
    { id: 'd1', institution: 'Bergen Maritime College', degree: 'BSc', field: 'Nautical Science' },
  ],
  languages: [
    { id: 'l1', name: 'Norwegian', proficiency: 'Native' },
    { id: 'l2', name: 'English', proficiency: 'Fluent' },
  ],
  certifications: [{ id: 'c1', name: 'STCW Basic Safety' }],
});

const ASKED: ClosedAsked[] = [
  { id: 'cert', question: 'Do you hold an STCW certificate?', choices: ['Yes', 'No'], many: false },
  {
    id: 'languages',
    question: 'Which languages do you work in?',
    choices: ['Danish', 'English', 'German', 'Norwegian'],
    many: true,
  },
  {
    id: 'degree',
    question: 'What is the highest level of education you have completed?',
    choices: ['Secondary school', 'Bachelor’s degree', 'Master’s degree', 'Doctorate'],
    many: false,
  },
  // Nothing on the resume says either of these: each is left.
  {
    id: 'night',
    question: 'Are you comfortable working night crossings?',
    choices: ['Yes', 'No'],
    many: false,
  },
  {
    id: 'licence',
    question: 'Do you hold a valid driving licence?',
    choices: ['Yes', 'No'],
    many: false,
  },
];

describe.runIf(key)('closed questions picked live', () => {
  const claude = anthropic({ id: 'live', apiKey: key ?? '' });

  it(
    'picks what the resume says, word for word, and leaves what it doesn’t',
    { timeout: 120_000 },
    async () => {
      const task = picksTask(ASKED, {
        profile: PROFILE,
        saved: [],
        job: 'Harbour Pilot',
        now: Date.UTC(2026, 11, 11),
      });
      if (task === undefined) throw new Error('No request.');

      const picked = await runTask(task, {
        connected: [claude],
        log: { record: () => Promise.resolve() },
      });

      expect(
        Object.fromEntries(picked.map(({ id, choices }) => [id, [...choices].sort()])),
      ).toEqual({
        cert: ['Yes'],
        languages: ['English', 'Norwegian'],
        degree: ['Bachelor’s degree'],
      });
    },
  );
});
