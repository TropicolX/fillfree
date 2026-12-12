import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { scriptedProvider } from '../../ai/scripted-provider';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { KeptLetter, KeptLetters } from '../../letters/kept-letters';
import { FLOOD, PARTS, PLANNER } from '../../letters/letter.fixture';
import type { ModelLetter } from '../../letters/request';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { letters, type Letters } from '../documents/letters';
import { LetterWayIn, writtenWords } from './LetterWayIn';

/*
 * The way to a job's cover letter from its detail, as someone about to apply sees it: the made-up
 * transport planner, an invented posting, the real service and store over the browser's
 * IndexedDB, and a scripted AI where they have one.
 */

/** What's logged as each test runs. */
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterAll(restoreLog);

let root: Root | undefined;
const dbs: AppDb[] = [];

afterEach(async () => {
  logged = [];
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const STAMP = 'a'.repeat(64);
const JOB = Job.parse({
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'example',
  sourceId: 'job-1',
  title: 'Transport Planner',
  company: 'Practice Studio',
  place: 'Leeds',
  listing: 'https://jobs.example.com/job-1',
});
const POSTING: KeptPosting = { jobId: 'job-1', from: 'example|job-1', stamp: STAMP, parts: PARTS };
const WRITTEN: ModelLetter = {
  paragraphs: [
    { from: 'opening', words: 'I’d like to apply for the Transport Planner role in Leeds.' },
    { from: 'J1', words: 'At Northwind Freight I plan delivery routes for 40 drivers.' },
    { from: 'closing', words: 'I’d be glad to talk about the role.' },
  ],
};

interface World {
  noAi?: boolean;
  posting?: KeptPosting;
  /** Where the way in can't be read. */
  unread?: boolean;
}

function world({ noAi = false, posting = POSTING, unread = false }: World = {}) {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  const store = new KeptLetters(db);
  const ai = scriptedProvider([{ value: WRITTEN }], {
    id: 'anthropic',
    ref: { kind: 'anthropic' },
    capabilities: DEFAULT_CAPABILITIES.anthropic,
  });
  const made = letters({
    inUse: () => Promise.resolve(PLANNER),
    profile: (id) => Promise.resolve(id === PLANNER.id ? PLANNER : undefined),
    profiles: () => Promise.resolve([PLANNER]),
    entries: () => Promise.resolve([FLOOD]),
    job: () => Promise.resolve(JOB),
    posting: () => Promise.resolve(posting),
    voice: () => Promise.resolve([]),
    changes: () => Promise.resolve([]),
    learn: () => Promise.resolve(),
    ais: () => Promise.resolve({ connected: noAi ? [] : [ai], spent: {} }),
    models: () => Promise.resolve(new Map([[ai.id, 'claude-opus-5-5']])),
    ask: async (task) => (await task.run(ai)).value,
    takesAtMost: 60_000,
    kept: store,
  });
  const shown: Letters = unread
    ? { ...made, wayIn: () => Promise.reject(new Error('Not read.')) }
    : made;
  const render = () => {
    const host = document.createElement('div');
    host.style.width = '640px';
    document.body.append(host);
    const mounted = createRoot(host);
    root = mounted;
    flushSync(() => {
      mounted.render(createElement(LetterWayIn, { jobId: 'job-1', letters: shown }));
    });
  };
  return { made, store, ai, render };
}

const WRITE = /^Write my cover letter, about \d+(\.\d)?¢$/u;
const heading = () => page.getByRole('heading', { name: 'Your cover letter for this job' });

describe('the way to a job’s cover letter from its detail', () => {
  it('offers to write it with their AI, saying who pays, and starts it at the press', async () => {
    const { render, store, ai } = world();
    render();
    await expect
      .element(
        page.getByText(
          'Written from your stories, in your voice, about what this job asks. You change any ' +
            'word. Your Anthropic account pays for it.',
        ),
      )
      .toBeVisible();
    // Showing it keeps nothing.
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();

    await userEvent.click(page.getByRole('button', { name: WRITE }));
    expect(location.hash).toBe('#/documents/job-1/letter');
    await vi.waitFor(async () => {
      expect(ai.requests).toHaveLength(1);
      expect((await store.of('job-1', PLANNER, STAMP))?.letter.paragraphs).toHaveLength(3);
    });
  });

  it('without an AI, leads to the page for them to write it', async () => {
    const { render, store } = world({ noAi: true });
    render();
    await expect.element(page.getByText('Write it yourself, set as your resume is.')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Write my cover letter' }))
      .toHaveAttribute('href', '#/documents/job-1/letter');
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
  });

  it('says how long the letter written for it is, with the way back to it', async () => {
    const { render, made } = world();
    const offered = await made.wayIn('job-1');
    if (offered?.offer === undefined) throw new Error('It should offer writing it.');
    await made.write('job-1', PLANNER.id, offered.offer);
    render();
    await expect.element(page.getByText('Written for this job, 29 words.')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Open your cover letter' }))
      .toHaveAttribute('href', '#/documents/job-1/letter');
    expect(page.getByRole('button', { name: WRITE }).query()).toBeNull();
  });

  it('says first where its posting asks for one', async () => {
    const asking: KeptPosting = {
      ...POSTING,
      parts: [...PARTS, { headings: ['How to apply'], lines: ['Send a CV and a cover letter.'] }],
    };
    world({ posting: asking }).render();
    await expect.element(page.getByText('Its posting asks for one.')).toBeVisible();
    const said = [...document.querySelectorAll('section p')].map((each) => each.textContent);
    expect(said[0]).toBe('Its posting asks for one.');
  });

  it('says nothing of the posting where it doesn’t ask for one', async () => {
    world().render();
    await expect.element(heading()).toBeVisible();
    expect(page.getByText('Its posting asks for one.').query()).toBeNull();
  });

  it('is left out where there’s nothing to write to', async () => {
    const { render, made } = world({ posting: { ...POSTING, parts: [] } });
    render();
    expect(await made.wayIn('job-1')).toBeUndefined();
    expect(heading().query()).toBeNull();
  });

  it('is left out where it can’t be read, and logs why', async () => {
    world({ unread: true }).render();
    await vi.waitFor(() => {
      expect(logged).toContainEqual({
        level: 'warn',
        message: 'Jobs: the way to a job’s cover letter couldn’t be read',
      });
    });
    expect(heading().query()).toBeNull();
  });
});

describe('how a job’s detail says its letter was written', () => {
  const kept = (words: readonly string[]) =>
    KeptLetter.parse({
      key: `job-1\u0000${PLANNER.id}`,
      jobId: 'job-1',
      profileId: PLANNER.id,
      posting: STAMP,
      profile: PLANNER.updatedAt,
      at: 1,
      job: { title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' },
      frame: {
        date: '12 December 2026',
        to: ['Practice Studio', 'Leeds'],
        greeting: 'Dear hiring team at Practice Studio,',
        signOff: 'Kind regards,',
        name: 'Ines Marlow',
      },
      paragraphs: words.map((each) => ({ words: each, flags: [] })),
      planted: [],
    });

  it('counts the words of its paragraphs', () => {
    expect(writtenWords(kept(['I plan routes.', 'Gladly.']))).toBe(
      'Written for this job, 4 words.',
    );
    expect(writtenWords(kept(['Gladly.']))).toBe('Written for this job, 1 word.');
  });

  it('says nothing of a letter with no words yet', () => {
    expect(writtenWords(kept(['', ' ']))).toBeUndefined();
  });
});
