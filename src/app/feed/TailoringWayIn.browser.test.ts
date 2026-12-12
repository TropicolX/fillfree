import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { scriptedProvider } from '../../ai/scripted-provider';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { KeptTailorings, type KeptTailoring } from '../../tailoring/kept-tailorings';
import type { ModelTailoring } from '../../tailoring/tailor';
import { FLOOD, PARTS, PLANNER } from '../../tailoring/tailor.fixture';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { type Tailorings, tailorings } from '../documents/tailorings';
import { tailoredWords, TailoringWayIn } from './TailoringWayIn';

/*
 * The way to a job's resume from its detail, as someone who has decided to apply sees it: the
 * made-up transport planner, an invented posting, the real service and store over the browser's
 * IndexedDB, and a scripted AI where they have one.
 */

let root: Root | undefined;
const dbs: AppDb[] = [];

afterEach(async () => {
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
  const render = () => {
    const host = document.createElement('div');
    host.style.width = '640px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    flushSync(() => {
      shown.render(createElement(TailoringWayIn, { jobId: 'job-1', tailorings: made }));
    });
  };
  return { made, store, ai, render };
}

const TAILOR = /^Tailor my resume, about \d+(\.\d)?¢$/u;

describe('the way to a job’s resume from its detail', () => {
  it('offers to tailor it with their AI, saying who pays, and starts it at the press', async () => {
    const { render, store, ai } = world();
    render();
    await expect
      .element(
        page.getByText(
          'Leads with what this job asks, and your AI says your lines in its words. You choose ' +
            'each change. Your Anthropic account pays for it.',
        ),
      )
      .toBeVisible();
    // Showing it keeps nothing.
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();

    await userEvent.click(page.getByRole('button', { name: TAILOR }));
    expect(location.hash).toBe('#/documents/job-1');
    await vi.waitFor(async () => {
      expect(ai.requests).toHaveLength(1);
      const found = await store.of('job-1', PLANNER, STAMP);
      expect(found !== undefined && 'kept' in found && found.kept.asked).toBe(true);
    });
  });

  it('without an AI, leads to the page to tailor it there', async () => {
    const { render, store } = world({ noAi: true });
    render();
    await expect
      .element(page.getByText('Leads with what this job asks. You choose each change.'))
      .toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Tailor my resume' }))
      .toHaveAttribute('href', '#/documents/job-1');
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
  });

  it('says how a tailoring kept for it stands, with the way back to it', async () => {
    const { render, made } = world();
    await made.open('job-1');
    render();
    await expect
      .element(page.getByText('Tailored for this job: 2 of 2 changes in use.'))
      .toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Open your resume for this job' }))
      .toHaveAttribute('href', '#/documents/job-1');
    expect(page.getByRole('button', { name: TAILOR }).elements()).toHaveLength(0);
  });

  it('says where the profile or posting changed since, and offers it afresh', async () => {
    const db = freshDb();
    await world({ db }).made.open('job-1');
    world({ db, profile: { ...PLANNER, updatedAt: 5 } }).render();
    await expect
      .element(page.getByText('Your profile or this posting has changed since you tailored it.'))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: TAILOR })).toBeVisible();
  });

  it('isn’t there where there’s nothing to tailor to', async () => {
    const { render, made } = world({ posting: { ...POSTING, parts: [] } });
    expect(await made.wayIn('job-1')).toBeUndefined();
    render();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(page.getByRole('heading', { name: 'Your resume for this job' }).elements()).toHaveLength(
      0,
    );
  });

  it('shows nothing of one job’s resume while the next one’s is read', async () => {
    const { made } = world();
    const slow: Tailorings = {
      ...made,
      wayIn: (jobId) => (jobId === 'job-1' ? made.wayIn(jobId) : new Promise(() => undefined)),
    };
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const show = (jobId: string) => {
      flushSync(() => {
        shown.render(createElement(TailoringWayIn, { jobId, tailorings: slow }));
      });
    };
    show('job-1');
    const heading = page.getByRole('heading', { name: 'Your resume for this job' });
    await expect.element(heading).toBeVisible();
    show('job-2');
    expect(heading.elements()).toHaveLength(0);
  });

  it('counts one change as one, and says where there was nothing to change', () => {
    const kept = (changes: number, on: boolean[]) =>
      ({
        changes: Array.from({ length: changes }, () => ({ kind: 'order' })),
        on,
      }) as unknown as KeptTailoring;
    expect(tailoredWords(kept(1, [true]))).toBe('Tailored for this job: 1 of 1 change in use.');
    expect(tailoredWords(kept(7, [true, true, false, true, true, true, false]))).toBe(
      'Tailored for this job: 5 of 7 changes in use.',
    );
    expect(tailoredWords(kept(0, []))).toBe(
      'Tailored for this job: it already leads with what this job asks.',
    );
  });
});
