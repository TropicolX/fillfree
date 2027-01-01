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
import { ForThisJob, letterWords } from './ForThisJob';

/*
 * The way to a job's cover letter under its ways, as someone about to apply sees it: the made-up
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
}

function world({ noAi = false, posting = POSTING }: World = {}) {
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
  const render = (wayIn: Letters['wayIn'] = (jobId) => made.wayIn(jobId)) => {
    const host = document.createElement('div');
    host.style.width = '640px';
    document.body.append(host);
    const mounted = createRoot(host);
    root = mounted;
    flushSync(() => {
      mounted.render(
        createElement(ForThisJob, { jobId: 'job-1', tailorings: undefined, letters: { wayIn } }),
      );
    });
  };
  return { made, store, ai, render };
}

/** The link, whatever it says. */
const link = () => page.getByRole('link', { name: /cover letter|Letter started/u });

describe('the way to a job’s cover letter, under its ways', () => {
  it('leads to the page to write it, and spends nothing at a press, with an AI or without', async () => {
    for (const noAi of [false, true]) {
      const { render, store, ai } = world({ noAi });
      render();
      const write = page.getByRole('link', { name: 'Write my cover letter', exact: true });
      await expect.element(write).toHaveAttribute('href', '#/documents/job-1/letter');
      // The page it opens says what writing it does, and who pays, before it starts.
      await userEvent.click(write);
      expect(location.hash).toBe('#/documents/job-1/letter');
      expect(ai.requests).toHaveLength(0);
      expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
      root?.unmount();
      document.body.replaceChildren();
      location.hash = '';
    }
  });

  it('says it’s started once it has words, the link the way back to it', async () => {
    const { render, made } = world();
    const offered = await made.wayIn('job-1');
    if (offered?.offer === undefined) throw new Error('It should offer writing it.');
    await made.write('job-1', PLANNER.id, offered.offer);
    render();
    await expect
      .element(page.getByRole('link', { name: 'Letter started' }))
      .toHaveAttribute('href', '#/documents/job-1/letter');
  });

  it('names the letter its posting asks for', async () => {
    const asking: KeptPosting = {
      ...POSTING,
      parts: [...PARTS, { headings: ['How to apply'], lines: ['Send a CV and a cover letter.'] }],
    };
    world({ posting: asking }).render();
    await expect
      .element(page.getByRole('link', { name: 'Write the cover letter it asks for' }))
      .toHaveAttribute('href', '#/documents/job-1/letter');
  });

  it('is left out where there’s nothing to write to', async () => {
    const { render, made } = world({ posting: { ...POSTING, parts: [] } });
    render();
    expect(await made.wayIn('job-1')).toBeUndefined();
    await vi.waitFor(() => {
      expect(document.querySelector('p')).toBeNull();
    });
    expect(link().query()).toBeNull();
  });

  it('says it couldn’t be read, and reads it again at “Try again”', async () => {
    const { made, render } = world();
    let fails = true;
    render(() => (fails ? Promise.reject(new Error('Not read.')) : made.wayIn('job-1')));
    await expect
      .element(page.getByText('fillfree couldn’t read what’s made for this job.'))
      .toBeVisible();
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Jobs: the way to a job’s cover letter couldn’t be read',
    });
    fails = false;
    const job = document.createElement('h2');
    job.textContent = 'Dock Scheduler';
    document.body.prepend(job);
    await userEvent.click(page.getByRole('button', { name: 'Try again' }));
    await expect.element(link()).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Dock Scheduler' })).toHaveFocus();
    expect(page.getByRole('button', { name: 'Try again' }).elements()).toEqual([]);
  });
});

describe('how a job’s letter link says where it stands', () => {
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

  it('says it’s started once a paragraph has words, and not before', () => {
    const way = { profileId: PLANNER.id, asked: false };
    expect(letterWords({ ...way, kept: kept(['Gladly.']) })).toBe('Letter started');
    expect(letterWords({ ...way, kept: kept(['', ' ']) })).toBe('Write my cover letter');
    expect(letterWords({ ...way, asked: true, kept: kept(['', ' ']) })).toBe(
      'Write the cover letter it asks for',
    );
  });
});
