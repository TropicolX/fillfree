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
import type { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { DOT } from '../../lib/text';
import { KeptTailorings } from '../../tailoring/kept-tailorings';
import type { ModelTailoring } from '../../tailoring/tailor';
import { FLOOD, PARTS, PLANNER } from '../../tailoring/tailor.fixture';
import '../../ui/base.css';
import '../../ui/tokens.css';
import type { Letters } from '../documents/letters';
import { type Tailorings, tailorings } from '../documents/tailorings';
import { ForThisJob } from './ForThisJob';

/*
 * The way to a job's resume under its ways, as someone who has decided to apply sees it: the
 * made-up transport planner, an invented posting, the real service and store over the browser's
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
const NOTHING_FOUND: ModelTailoring = { lines: [], stories: [] };

interface World {
  noAi?: boolean;
  profile?: Profile;
  posting?: KeptPosting;
  db?: AppDb;
}

function freshDb() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return db;
}

function world({ noAi = false, profile = PLANNER, posting = POSTING, db = freshDb() }: World = {}) {
  const store = new KeptTailorings(db);
  const ai = scriptedProvider([{ value: NOTHING_FOUND }], {
    id: 'anthropic',
    ref: { kind: 'anthropic' },
    capabilities: DEFAULT_CAPABILITIES.anthropic,
  });
  const made = tailorings({
    inUse: () => Promise.resolve(profile),
    profile: (id) => Promise.resolve(id === profile.id ? profile : undefined),
    profiles: () => Promise.resolve([profile]),
    entries: () => Promise.resolve([FLOOD]),
    job: () => Promise.resolve(JOB),
    posting: () => Promise.resolve(posting),
    ais: () => Promise.resolve({ connected: noAi ? [] : [ai], spent: {} }),
    models: () => Promise.resolve(new Map([[ai.id, 'claude-opus-5-5']])),
    ask: async (task) => (await task.run(ai)).value,
    takesAtMost: 60_000,
    kept: store,
  });
  const render = (
    letters?: Pick<Letters, 'wayIn'>,
    shownTailorings: Pick<Tailorings, 'wayIn'> = made,
  ) => {
    const host = document.createElement('div');
    host.style.width = '640px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    flushSync(() => {
      shown.render(
        createElement(ForThisJob, { jobId: 'job-1', tailorings: shownTailorings, letters }),
      );
    });
  };
  return { made, store, ai, render };
}

const tailor = () => page.getByRole('link', { name: 'Tailor my resume', exact: true });

describe('the way to a job’s resume, under its ways', () => {
  it('leads to the page to tailor it, and spends nothing at a press, with an AI or without', async () => {
    for (const noAi of [false, true]) {
      const { render, store, ai } = world({ noAi });
      render();
      await expect.element(tailor()).toHaveAttribute('href', '#/documents/job-1');
      // The page it opens says what tailoring does, and who pays, before it starts.
      await userEvent.click(tailor());
      expect(location.hash).toBe('#/documents/job-1');
      expect(ai.requests).toHaveLength(0);
      expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
      root?.unmount();
      document.body.replaceChildren();
      location.hash = '';
    }
  });

  it('says it’s tailored once it is, the link the way back to it', async () => {
    const { render, made } = world();
    await made.open('job-1');
    render();
    await expect
      .element(page.getByRole('link', { name: 'Resume tailored' }))
      .toHaveAttribute('href', '#/documents/job-1');
    expect(tailor().query()).toBeNull();
  });

  it('offers it again where the profile or posting changed since', async () => {
    const db = freshDb();
    await world({ db }).made.open('job-1');
    world({ db, profile: { ...PLANNER, updatedAt: 5 } }).render();
    await expect
      .element(page.getByRole('link', { name: 'Tailor my resume again' }))
      .toHaveAttribute('href', '#/documents/job-1');
  });

  it('isn’t there where there’s nothing to tailor to', async () => {
    const { render, made } = world({ posting: { ...POSTING, parts: [] } });
    expect(await made.wayIn('job-1')).toBeUndefined();
    render();
    await vi.waitFor(() => {
      expect(document.querySelector('p')).toBeNull();
    });
  });

  it('says it couldn’t be read, the way to its letter still there', async () => {
    const { render } = world();
    render(
      { wayIn: () => Promise.resolve({ profileId: 'p1', asked: true }) },
      { wayIn: () => Promise.reject(new Error('Not read.')) },
    );
    await expect
      .element(page.getByText('fillfree couldn’t read what’s made for this job.'))
      .toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Write the cover letter it asks for' }))
      .toBeVisible();
    expect(tailor().elements()).toEqual([]);
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Jobs: the way to a job’s resume couldn’t be read',
    });
  });

  it('puts a dot between it and the letter’s, on one line in the small type', async () => {
    const { render } = world();
    render({ wayIn: () => Promise.resolve({ profileId: PLANNER.id, asked: false }) });
    await expect.element(tailor()).toBeVisible();
    const line = tailor().element().parentElement;
    expect(line?.textContent).toBe(`Tailor my resume${DOT}Write my cover letter`);
    expect(line?.getAttribute('aria-hidden')).toBeNull();
  });

  it('holds its line’s place while the next job’s is read, showing nothing of the last', async () => {
    const { made } = world();
    const slow: Pick<Tailorings, 'wayIn'> = {
      wayIn: (jobId) => (jobId === 'job-1' ? made.wayIn(jobId) : new Promise(() => undefined)),
    };
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const show = (jobId: string) => {
      flushSync(() => {
        shown.render(
          createElement(ForThisJob, {
            jobId,
            tailorings: slow,
            letters: undefined,
            className: 'held',
          }),
        );
      });
    };
    show('job-1');
    await expect.element(tailor()).toBeVisible();
    show('job-2');
    expect(tailor().query()).toBeNull();
    const held = document.querySelector('p.held');
    expect(held?.getAttribute('aria-hidden')).toBe('true');
    expect(held?.textContent).toBe('');
  });
});
