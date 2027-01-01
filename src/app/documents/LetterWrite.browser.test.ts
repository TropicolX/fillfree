import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import type { Provider } from '../../ai/provider';
import type { Task } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import type { TemplateId } from '../../documents/template-ids';
import type { BankEntry } from '../../bank/entry';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { KeptLetters } from '../../letters/kept-letters';
import { FLOOD, PARTS, PLANNER } from '../../letters/letter.fixture';
import { AGAIN_TASK, LETTER_TASK, type ModelLetter } from '../../letters/request';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import { centsOf } from '../feed/read-words';
import { DocumentsPage, type DocumentServices } from './DocumentsPage';
import { KEEP_AFTER } from './LetterEditor';
import { letters, type Letters } from './letters';
import { tailorings } from './tailorings';

/*
 * Their AI writing a job's cover letter on its page, as someone with an AI connected asks for it,
 * reads it and puts back what was there: the made-up planner and story, an invented posting, the
 * real service and store over the browser's IndexedDB, and a scripted AI that answers as told.
 */

/** What's logged as each test runs. */
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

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

/** Their AI's letter, with no tell-tale in it, so it's the one request. */
const WRITTEN: ModelLetter = {
  paragraphs: [
    { from: 'opening', words: 'I’d like to apply for the Transport Planner role in Leeds.' },
    { from: 'J1', words: 'At Northwind Freight I plan delivery routes for 40 drivers.' },
    { from: 'closing', words: 'I’d be glad to talk about the role.' },
  ],
};

/** What their AI is, as it can change while the page is open. */
interface Theirs {
  connected: boolean;
  model: string;
}

/** What the letter is written from and to, as it can change while the page is open. */
interface Held {
  profile: Profile;
  entries: readonly BankEntry[];
  job: Job | undefined;
}

interface World {
  theirs?: Theirs;
  held?: Held;
  /** How their AI answers, where it isn't with `WRITTEN`; `ai` is the scripted one. */
  answer?: (task: Task<unknown>, ai: Provider, signal: AbortSignal) => Promise<unknown>;
  /** The longest their AI may take, in milliseconds. */
  takesAtMost?: number;
  /** Where nothing can be kept. */
  unkept?: boolean;
  posting?: KeptPosting;
  db?: AppDb;
  /** What their AI answers, in turn, where it isn't `WRITTEN` each time. */
  script?: readonly unknown[];
  /** While `now` is true, the posting can't be read. */
  unread?: { now: boolean };
}

function freshDb() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return db;
}

/** A promise and what settles it, for an answer that comes when the test says. */
function later() {
  return Promise.withResolvers<undefined>();
}

function show({
  theirs = { connected: true, model: 'claude-opus-5-5' },
  held = { profile: PLANNER, entries: [FLOOD], job: JOB },
  answer,
  unkept = false,
  posting = POSTING,
  db = freshDb(),
  script = [WRITTEN, WRITTEN, WRITTEN],
  unread = { now: false },
  takesAtMost = 60_000,
}: World = {}) {
  const store = new KeptLetters(db);
  const closed = () => Promise.reject(new Error('The database is closed.'));
  // An answer for each time it's written in a test.
  const ai = scriptedProvider(
    script.map((value) => ({ value })),
    {
      id: 'anthropic',
      ref: { kind: 'anthropic' },
      capabilities: DEFAULT_CAPABILITIES.anthropic,
    },
  );
  const made: Letters = letters({
    inUse: () => Promise.resolve(held.profile),
    profile: (id) => Promise.resolve(id === PLANNER.id ? held.profile : undefined),
    profiles: () => Promise.resolve([held.profile]),
    entries: () => Promise.resolve(held.entries),
    job: () => Promise.resolve(held.job),
    posting: () =>
      unread.now
        ? Promise.reject(new Error('The posting can’t be read.'))
        : Promise.resolve(posting),
    voice: () => Promise.resolve([]),
    changes: () => Promise.resolve([]),
    learn: () => Promise.resolve(),
    ais: () => Promise.resolve({ connected: theirs.connected ? [ai] : [], spent: {} }),
    models: () => Promise.resolve(new Map([[ai.id, theirs.model]])),
    ask: <T>(task: Task<T>, signal: AbortSignal) =>
      (answer === undefined
        ? task.run(ai).then(({ value }) => value)
        : answer(task, ai, signal)) as Promise<T>,
    takesAtMost,
    kept: unkept
      ? {
          of: store.of.bind(store),
          ofProfile: store.ofProfile.bind(store),
          keep: closed,
          edit: closed,
          place: closed,
        }
      : store,
  });
  const services: DocumentServices = {
    read: () => Promise.resolve(PLANNER),
    list: () => Promise.resolve([{ id: PLANNER.id, name: PLANNER.name }]),
    open: (id) => Promise.resolve(id === PLANNER.id ? PLANNER : null),
    faces: () => Promise.resolve(INTER_FOR_TESTS),
    chosenTemplate: () => Promise.resolve<TemplateId>('plain'),
    keepTemplate: () => Promise.resolve(),
    save: vi.fn(),
    addResume: vi.fn(),
    openProfile: vi.fn(),
    job: () => Promise.resolve(held.job),
    posting: () => Promise.resolve(posting),
    tailorings: tailorings({
      inUse: () => Promise.resolve(PLANNER),
      profile: () => Promise.resolve(undefined),
      profiles: () => Promise.resolve([]),
      entries: () => Promise.resolve([]),
      job: () => Promise.resolve(undefined),
      posting: () => Promise.resolve(undefined),
      ais: () => Promise.resolve({ connected: [], spent: {} }),
      models: () => Promise.resolve(new Map()),
      ask: closed,
      takesAtMost: 60_000,
      kept: { of: closed, keep: closed, choose: closed, ofProfile: closed },
    }),
    storyNames: () => Promise.resolve(new Map()),
    letters: made,
  };
  const render = () => {
    location.hash = '#/documents/job-1/letter';
    const host = document.createElement('div');
    host.style.width = '760px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    flushSync(() => {
      shown.render(createElement(DocumentsPage, services));
    });
  };
  return { render, store, made, ai };
}

const part = (name: string) => page.getByRole('textbox', { name, exact: true });
const writeButton = (word: string) =>
  page.getByRole('button', { name: new RegExp(`^${word}, about [\\d.]+¢$`, 'u') });
const writing = () =>
  page.getByText('Your AI is writing your letter. It takes about half a minute.');

/** Keys pressed at the end of a part's words, as someone adding to them does. */
async function typeAtEnd(name: string, keys: string) {
  await expect.element(part(name)).toBeVisible();
  const box = part(name).element() as HTMLTextAreaElement;
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
  await userEvent.keyboard(keys);
}

describe('their AI writing a job’s cover letter', () => {
  it('says what writing it does and costs, then puts it in the letter’s place', async () => {
    const gate = later();
    const { render, store, ai } = show({
      answer: async (task) => {
        await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    render();
    await expect
      .element(
        page.getByText(
          'Your AI writes your letter from your stories, in your voice, about what this job ' +
            'asks. Your Anthropic account pays for it.',
        ),
      )
      .toBeVisible();
    await userEvent.click(writeButton('Write my cover letter'));

    await expect.element(writing()).toBeVisible();
    await expect.element(writing()).toHaveFocus();
    await expect.element(part('Greeting')).toHaveAttribute('readonly');
    await expect.element(part('Paragraph 1')).not.toBeInTheDocument();

    gate.resolve(undefined);
    await expect
      .element(part('Paragraph 2'))
      .toHaveValue('At Northwind Freight I plan delivery routes for 40 drivers.');
    await expect.element(part('Paragraph 1')).toHaveFocus();
    await expect.element(part('Greeting')).not.toHaveAttribute('readonly');
    await expect.element(page.getByText('Your letter is here: 3 paragraphs.')).toBeInTheDocument();
    await expect
      .element(
        page.getByText(
          'Change any word. What you change is kept, and teaches fillfree how you write.',
        ),
      )
      .toBeVisible();
    await expect.element(writeButton('Write it again')).toBeVisible();
    // Nothing of theirs was there, so there's nothing to put back.
    await expect.element(page.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect((await store.of('job-1', PLANNER, STAMP))?.letter.paragraphs).toHaveLength(3);
  });

  it('offers it over a letter with no words, whose lines to start with are in it', async () => {
    const { render, ai } = show();
    render();
    const write = writeButton('Write my cover letter');
    const lines = page.getByRole('group', { name: /^Or start with a line of yours\./u });
    await expect.element(write).toBeVisible();
    await expect.element(lines).toBeVisible();
    const edges = (of: Element) => of.getBoundingClientRect();
    expect(edges(write.element()).bottom).toBeLessThan(edges(part('Date').element()).top);
    expect(edges(lines.element()).top).toBeGreaterThan(edges(part('Paragraph 1').element()).top);

    // A line of theirs costs nothing, and starts it as well as typing does.
    await lines.getByRole('button').first().click();
    await expect
      .poll(() => (part('Paragraph 1').element() as HTMLTextAreaElement).value)
      .toMatch(/^I’ve been a Route Planner at Northwind Freight/u);
    expect(ai.requests).toHaveLength(0);
  });

  it('puts back what was there with Undo, typed just before the press too', async () => {
    const { render, store } = show();
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(part('Paragraph 3')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(part('Paragraph 1')).toHaveValue('I plan routes.');
    await expect.element(part('Paragraph 2')).not.toBeInTheDocument();
    await expect.element(part('Paragraph 1')).toHaveFocus();
    await vi.waitFor(async () => {
      const kept = await store.of('job-1', PLANNER, STAMP);
      expect(kept?.letter.paragraphs.map(({ words }) => words)).toEqual(['I plan routes.']);
    });
  });

  it('keeps words typed just before writing it again, never over the new letter', async () => {
    const { render, store } = show();
    render();
    await userEvent.click(writeButton('Write my cover letter'));
    await typeAtEnd('Paragraph 2', ' Every week.');
    await userEvent.click(writeButton('Write it again'));
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect
      .element(part('Paragraph 2'))
      .toHaveValue('At Northwind Freight I plan delivery routes for 40 drivers.');
    // Past the half second a key waits for the next, the letter kept is still the new one.
    await new Promise((done) => setTimeout(done, KEEP_AFTER * 2));
    const kept = await store.of('job-1', PLANNER, STAMP);
    expect(kept?.letter.paragraphs.map(({ words }) => words)).toEqual(
      WRITTEN.paragraphs.map(({ words }) => words),
    );

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(part('Paragraph 2'))
      .toHaveValue('At Northwind Freight I plan delivery routes for 40 drivers. Every week.');
  });

  it('takes Undo away once they type in the letter their AI wrote', async () => {
    const { render, made } = show();
    // Theirs, kept before the page opens, so there's something to put back.
    const { letter } = (await made.open('job-1', PLANNER.id)) ?? {};
    if (letter === undefined) throw new Error('The letter should open.');
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] });
    render();
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await typeAtEnd('Paragraph 3', ' Thank you.');
    await expect.element(page.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    await expect.element(writeButton('Write it again')).toBeVisible();
  });

  it('says what failed, with another try at its price, and keeps what was there', async () => {
    const { render } = show({
      answer: () => Promise.reject(new ProviderError('overloaded', 'Busy.')),
    });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await expectReportIt('E208', 'documents');
    await expect.element(writeButton('Try again')).toHaveFocus();
    await expect.element(part('Paragraph 1')).toHaveValue('I plan routes.');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter couldn’t be written',
    });
  });

  it('says what failed where it isn’t their AI, and logs why', async () => {
    const { render } = show({ answer: () => Promise.reject(new Error('Not read.')) });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await expect
      .element(page.getByText(/^Anthropic couldn’t handle that request\./u))
      .toBeVisible();
    await expect.element(part('Paragraph 1')).toHaveValue('I plan routes.');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter couldn’t be written',
    });
  });

  it('says it took too long, and logs why', async () => {
    const { render } = show({
      takesAtMost: 50,
      answer: (_task, _ai, signal) =>
        new Promise((_done, fail) => {
          signal.addEventListener('abort', () => {
            fail(new Error('Stopped at the time limit.'));
          });
        }),
    });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(writeButton('Try again')).toHaveFocus();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter couldn’t be written',
    });
  });

  it('says it came back empty, and logs why', async () => {
    const { render } = show({ script: [{ ...WRITTEN, paragraphs: [] }] });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(page.getByRole('link', { name: 'Report it' })).toBeVisible();
    await expect.element(part('Paragraph 1')).toHaveValue('I plan routes.');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter couldn’t be written',
    });
  });

  it('logs why where the letter can’t be read again once it’s written', async () => {
    const unread = { now: false };
    const { render } = show({
      unread,
      answer: (task, ai) => {
        unread.now = true;
        return task.run(ai).then(({ value }) => value);
      },
    });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await vi.waitFor(() => {
      expect(logged).toContainEqual({
        level: 'warn',
        message: 'Documents: a cover letter couldn’t be read again',
      });
    });
  });

  it('sends nothing where its price went up by the press, and offers it again', async () => {
    const theirs = { connected: true, model: 'claude-sonnet-5-5' };
    const { render, ai } = show({ theirs });
    render();
    await expect.element(writeButton('Write my cover letter')).toBeVisible();
    theirs.model = 'claude-opus-5-5';
    await userEvent.click(writeButton('Write my cover letter'));
    await expect
      .element(
        page.getByText('Nothing was sent, as your AI or its price changed since this was shown.'),
      )
      .toHaveFocus();
    await expect.element(writeButton('Write my cover letter')).toBeVisible();
    expect(ai.requests).toHaveLength(0);
  });

  it('says none of their AIs can, where none is left by the press', async () => {
    const theirs = { connected: true, model: 'claude-opus-5-5' };
    const { render, ai } = show({ theirs });
    render();
    await expect.element(writeButton('Write my cover letter')).toBeVisible();
    theirs.connected = false;
    await userEvent.click(writeButton('Write my cover letter'));
    await expect
      .element(page.getByText('None of your AIs can do it now, so nothing was sent.'))
      .toHaveFocus();
    await expect.element(page.getByRole('link', { name: 'Connect an AI' })).toBeVisible();
    expect(ai.requests).toHaveLength(0);
  });

  it('says where nothing is left to write from by the press, with a story to add', async () => {
    const held: Held = { profile: PLANNER, entries: [FLOOD], job: JOB };
    const { render, ai } = show({ held });
    render();
    await expect.element(writeButton('Write my cover letter')).toBeVisible();
    held.profile = { ...PLANNER, experience: [], projects: [] };
    held.entries = [];
    await userEvent.click(writeButton('Write my cover letter'));
    await expect
      .element(
        page.getByText('Your profile doesn’t say enough about work like this for a letter yet.'),
      )
      .toHaveFocus();
    await expect.element(page.getByRole('link', { name: 'Add a story' })).toBeVisible();
    await expect.element(page.getByText('None of your AIs can do it now')).not.toBeInTheDocument();
    expect(ai.requests).toHaveLength(0);
  });

  it('reads the page again where the job is gone by the press', async () => {
    const held: Held = { profile: PLANNER, entries: [FLOOD], job: JOB };
    const { render, ai } = show({ held });
    render();
    await expect.element(writeButton('Write my cover letter')).toBeVisible();
    held.job = undefined;
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(page.getByRole('heading', { name: 'That job isn’t here' })).toBeVisible();
    expect(ai.requests).toHaveLength(0);
  });

  it('prices writing it again as it is once the letter is here', async () => {
    const gate = later();
    const theirs = { connected: true, model: 'claude-sonnet-5-5' };
    const { render, made, ai } = show({
      theirs,
      answer: async (task) => {
        await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    const first = await made.open('job-1', PLANNER.id);
    render();
    await userEvent.click(writeButton('Write my cover letter'));
    await expect.element(writing()).toBeVisible();
    // Another model chosen in settings while it's written: writing it again costs what it does.
    theirs.model = 'claude-opus-5-5';
    gate.resolve(undefined);
    await expect.element(part('Paragraph 3')).toBeVisible();
    const now = await made.open('job-1', PLANNER.id);
    if (now?.offer?.price === undefined) throw new Error('It should be priced.');
    expect(now.offer.price).not.toBe(first?.offer?.price);
    await expect
      .element(writeButton('Write it again'))
      .toHaveTextContent(`Write it again, about ${centsOf(now.offer.price)}¢`);
  });

  it('says the posting has changed since, with writing it again over the letter', async () => {
    const db = freshDb();
    const { made } = show({ db });
    const opened = await made.open('job-1', PLANNER.id);
    if (opened?.offer === undefined) throw new Error('It should offer writing it.');
    await made.write('job-1', PLANNER.id, opened.offer);
    // The posting read again since, over the same store.
    show({ db, posting: { ...POSTING, stamp: 'b'.repeat(64) } }).render();
    const said = page.getByText('Your profile or this posting has changed since this was written.');
    await expect.element(said).toBeVisible();
    await expect.element(writeButton('Write it again')).toBeVisible();
    // Over the letter, as it's said before it's read.
    const over = said.element().compareDocumentPosition(part('Paragraph 1').element());
    expect(over & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says where a letter changed since has nothing left to write it again from', async () => {
    const db = freshDb();
    const { made } = show({ db });
    const opened = await made.open('job-1', PLANNER.id);
    if (opened?.offer === undefined) throw new Error('It should offer writing it.');
    await made.write('job-1', PLANNER.id, opened.offer);
    const held: Held = {
      profile: { ...PLANNER, experience: [], projects: [] },
      entries: [],
      job: JOB,
    };
    show({ db, held, posting: { ...POSTING, stamp: 'b'.repeat(64) } }).render();
    await expect
      .element(page.getByText('Your profile or this posting has changed since this was written.'))
      .toBeVisible();
    await expect
      .element(
        page.getByText('Your profile doesn’t say enough about work like this for a letter yet.'),
      )
      .toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Add a story' })).toBeVisible();
  });

  it('follows a request started before the page opened', async () => {
    const gate = later();
    const { render, made, ai } = show({
      answer: async (task) => {
        await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    const opened = await made.open('job-1', PLANNER.id);
    if (opened?.offer === undefined) throw new Error('It should offer writing it.');
    void made.write('job-1', PLANNER.id, opened.offer);
    render();
    await expect.element(writing()).toBeVisible();
    gate.resolve(undefined);
    await expect.element(part('Paragraph 3')).toHaveValue('I’d be glad to talk about the role.');
  });

  it('says where Undo can’t keep the letter as it was, and shows it all the same', async () => {
    const { render } = show({ unkept: true });
    render();
    await typeAtEnd('Paragraph 1', 'I plan routes.');
    await userEvent.click(writeButton('Write my cover letter'));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(part('Paragraph 1')).toHaveValue('I plan routes.');
    await expect
      .element(
        page.getByText(
          'fillfree couldn’t keep your letter as it was. It holds until you leave this page. ' +
            'Code E149.',
        ),
      )
      .toBeVisible();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter couldn’t be put back as it was',
    });
  });
});

/** Their AI's second paragraph written again, with a figure their profile doesn't give. */
const AGAIN = { words: 'At Northwind Freight I plan the routes of 60 drivers each week.' };

const paragraphAgain = (n: number) =>
  page.getByRole('button', { name: 'Write this again' }).nth(n - 1);
const writingAgain = () => page.getByText('Writing it again');

/** The letter their AI wrote, on the page, before a paragraph of it is written again. */
async function written(world: World = {}) {
  const shown = show(world);
  const opened = await shown.made.open('job-1', PLANNER.id);
  if (opened?.offer === undefined) throw new Error('It should offer writing it.');
  await shown.made.write('job-1', PLANNER.id, opened.offer);
  shown.render();
  await expect.element(part('Paragraph 3')).toBeVisible();
  return shown;
}

describe('their AI writing a paragraph of a job’s cover letter again', () => {
  it('says once what it costs, and under each of its paragraphs, near, offers it', async () => {
    const { made } = await written({ script: [WRITTEN, AGAIN] });
    const now = await made.open('job-1', PLANNER.id);
    if (now?.again?.price === undefined) throw new Error('It should be priced.');
    await expect
      .element(
        page.getByText(
          `Writing a paragraph again costs about ${centsOf(now.again.price)}¢ on your ` +
            'Anthropic account.',
        ),
      )
      .toBeVisible();
    expect(page.getByRole('button', { name: 'Write this again' }).elements()).toHaveLength(3);
    // Quiet till its paragraph is near, and there for the keyboard all the same.
    const quiet = (n: number) => {
      const wrapper = paragraphAgain(n).element().parentElement;
      if (wrapper === null) throw new Error('The button should be in its wrapper.');
      return getComputedStyle(wrapper);
    };
    await expect.poll(() => quiet(2).opacity).toBe('0');
    (part('Paragraph 2').element() as HTMLTextAreaElement).focus();
    await expect.poll(() => quiet(2).opacity).toBe('1');
    expect(quiet(1).opacity).toBe('0');
  });

  it('keeps its place with no connection, under the line that says it needs one', async () => {
    await written({ script: [WRITTEN, AGAIN] });
    const box = () => paragraphAgain(2).element().getBoundingClientRect();
    const { left } = box();
    try {
      goOnline(false);
      await expect
        .element(paragraphAgain(2))
        .toHaveAccessibleDescription('Your AI answers once you’re back online.');
      expect(box().left).toBe(left);
    } finally {
      backOnline();
    }
  });

  it('writes one again in its place, that one still and the rest not till it’s here', async () => {
    const gate = later();
    const shown = await written({
      script: [WRITTEN, AGAIN],
      answer: async (task, ai) => {
        if (task.name === AGAIN_TASK) await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    await userEvent.click(paragraphAgain(2));
    expect(document.activeElement?.textContent).toContain('Writing it again');
    await expect.element(part('Paragraph 2')).toHaveAttribute('readonly');
    await expect.element(part('Paragraph 1')).not.toHaveAttribute('readonly');
    // The whole letter waits till the paragraph's here.
    await expect.element(writeButton('Write it again')).not.toBeInTheDocument();

    gate.resolve(undefined);
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
    await expect.element(part('Paragraph 2')).toHaveFocus();
    await expect.element(part('Paragraph 2')).not.toHaveAttribute('readonly');
    await expect.element(page.getByText('Paragraph 2 is written again.')).toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect.element(writeButton('Write it again')).toBeVisible();
    const kept = await shown.store.of('job-1', PLANNER, STAMP);
    expect(kept?.letter.paragraphs[1]?.words).toBe(AGAIN.words);
  });

  it('puts it back with Undo, as it was typed just before the press', async () => {
    const { store } = await written({ script: [WRITTEN, AGAIN] });
    await typeAtEnd('Paragraph 2', ' Mostly by night.');
    await userEvent.click(paragraphAgain(2));
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    const was = 'At Northwind Freight I plan delivery routes for 40 drivers. Mostly by night.';
    await expect.element(part('Paragraph 2')).toHaveValue(was);
    await expect.element(part('Paragraph 2')).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    await expect
      .poll(async () => (await store.of('job-1', PLANNER, STAMP))?.letter)
      .toMatchObject({
        paragraphs: [{}, { words: was, written: WRITTEN.paragraphs[1]?.words }, {}],
      });
  });

  it('takes Undo away once they type in that paragraph, not in another', async () => {
    await written({ script: [WRITTEN, AGAIN] });
    await userEvent.click(paragraphAgain(2));
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await typeAtEnd('Paragraph 1', ' Gladly.');
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await typeAtEnd('Paragraph 2', ' Mostly by night.');
    await expect.element(page.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('keeps what’s typed in another paragraph while one is written again', async () => {
    const gate = later();
    const shown = await written({
      script: [WRITTEN, AGAIN],
      answer: async (task, ai) => {
        if (task.name === AGAIN_TASK) await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    await userEvent.click(paragraphAgain(2));
    await expect.element(writingAgain()).toBeVisible();
    await typeAtEnd('Paragraph 1', ' Gladly.');
    // It comes before their words are kept, which mustn't be kept over it.
    gate.resolve(undefined);
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
    await new Promise((done) => setTimeout(done, KEEP_AFTER * 2));
    const kept = await shown.store.of('job-1', PLANNER, STAMP);
    expect(kept?.letter.paragraphs.map(({ words }) => words)).toEqual([
      `${WRITTEN.paragraphs[0]?.words ?? ''} Gladly.`,
      AGAIN.words,
      WRITTEN.paragraphs[2]?.words,
    ]);
  });

  it('leaves what the whole letter’s last press came to, and waits, once one is', async () => {
    const gate = later();
    let wholes = 0;
    await written({
      script: [WRITTEN, AGAIN],
      answer: async (task, ai) => {
        if (task.name === LETTER_TASK) {
          wholes += 1;
          if (wholes > 1) throw new ProviderError('overloaded', 'Busy.');
        }
        if (task.name === AGAIN_TASK) await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    await userEvent.click(writeButton('Write it again'));
    await expect.element(page.getByText(/E\d{3}/u)).toBeVisible();
    await expect.element(writeButton('Try again')).toBeVisible();
    await userEvent.click(paragraphAgain(2));
    await expect.element(writingAgain()).toBeVisible();
    // Nothing writes the whole letter over the paragraph while it's written.
    await expect.element(page.getByText(/E\d{3}/u)).not.toBeInTheDocument();
    await expect.element(writeButton('Try again')).not.toBeInTheDocument();
    await expect.element(writeButton('Write it again')).not.toBeInTheDocument();

    gate.resolve(undefined);
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
    await expect.element(writeButton('Write it again')).toBeVisible();
  });

  it('prints it as it is: a paragraph written again, put back, or the whole of it', async () => {
    const [opening, , closing] = WRITTEN.paragraphs;
    if (opening === undefined || closing === undefined) throw new Error('It has three.');
    await written({ script: [WRITTEN, AGAIN, { paragraphs: [opening, closing] }] });
    // Its words, as its head counts them.
    const counted = (words: number) => page.getByText(`${String(words)} words`, { exact: true });
    await expect.element(counted(29)).toBeVisible();
    await userEvent.click(paragraphAgain(2));
    await expect.element(counted(31)).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(counted(29)).toBeVisible();
    await userEvent.click(writeButton('Write it again'));
    await expect.element(counted(19)).toBeVisible();
  });

  it('says under it why it was flagged, till what it’s about is out of its words', async () => {
    await written({ script: [WRITTEN, AGAIN] });
    await userEvent.click(paragraphAgain(2));
    const flag = page.getByText('Says 60, which your profile doesn’t.');
    await expect.element(flag).toBeVisible();
    const box = part('Paragraph 2').element() as HTMLTextAreaElement;
    box.focus();
    box.select();
    await userEvent.keyboard('At Northwind Freight I plan the routes of 40 drivers.');
    await expect.element(flag).not.toBeInTheDocument();
  });

  it('says under it what failed, with another try at its price, and keeps it', async () => {
    await written({
      answer: (task, ai) =>
        task.name === LETTER_TASK
          ? task.run(ai).then(({ value }) => value)
          : Promise.reject(new ProviderError('overloaded', 'Busy.')),
    });
    await userEvent.click(paragraphAgain(2));
    await expect.element(page.getByText(/^Anthropic is busy right now\./u)).toBeVisible();
    await expect.element(writeButton('Try again')).toHaveFocus();
    await expect
      .element(part('Paragraph 2'))
      .toHaveValue('At Northwind Freight I plan delivery routes for 40 drivers.');
    await expect.element(part('Paragraph 2')).not.toHaveAttribute('readonly');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a paragraph couldn’t be written again',
    });
  });

  it('says under it what failed where it isn’t their AI, and logs why', async () => {
    await written({
      answer: (task, ai) =>
        task.name === LETTER_TASK
          ? task.run(ai).then(({ value }) => value)
          : Promise.reject(new Error('Not read.')),
    });
    await userEvent.click(paragraphAgain(2));
    await expect
      .element(page.getByText(/^Anthropic couldn’t handle that request\./u))
      .toBeVisible();
    await expect.element(part('Paragraph 2')).not.toHaveAttribute('readonly');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a paragraph couldn’t be written again',
    });
  });

  it('says where nothing is left to write it again from by the press', async () => {
    const held: Held = { profile: PLANNER, entries: [FLOOD], job: JOB };
    const { ai } = await written({ held, script: [WRITTEN, AGAIN] });
    held.profile = { ...PLANNER, experience: [], projects: [] };
    held.entries = [];
    await userEvent.click(paragraphAgain(2));
    await expect
      .element(
        page.getByText('Your profile doesn’t say enough about work like this for a letter yet.'),
      )
      .toHaveFocus();
    await expect.element(page.getByRole('link', { name: 'Add a story' })).toBeVisible();
    expect(ai.requests).toHaveLength(1);
  });

  it('follows a paragraph written again from before the page opened', async () => {
    const gate = later();
    const shown = show({
      script: [WRITTEN, AGAIN],
      answer: async (task, ai) => {
        if (task.name === AGAIN_TASK) await gate.promise;
        return (await task.run(ai)).value;
      },
    });
    const opened = await shown.made.open('job-1', PLANNER.id);
    if (opened?.offer === undefined) throw new Error('It should offer writing it.');
    await shown.made.write('job-1', PLANNER.id, opened.offer);
    const now = await shown.made.open('job-1', PLANNER.id);
    if (now?.again === undefined) throw new Error('It should offer writing one again.');
    void shown.made.again('job-1', PLANNER.id, 1, now.again);
    shown.render();
    await expect.element(writingAgain()).toBeVisible();
    await expect.element(part('Paragraph 2')).toHaveAttribute('readonly');
    gate.resolve(undefined);
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
  });

  it('says where Undo can’t keep the paragraph as it was, and shows it all the same', async () => {
    const db = freshDb();
    const { made } = show({ db });
    const opened = await made.open('job-1', PLANNER.id);
    if (opened?.offer === undefined) throw new Error('It should offer writing it.');
    await made.write('job-1', PLANNER.id, opened.offer);
    show({ db, unkept: true, script: [AGAIN] }).render();
    await userEvent.click(paragraphAgain(2));
    await expect.element(part('Paragraph 2')).toHaveValue(AGAIN.words);
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(part('Paragraph 2'))
      .toHaveValue('At Northwind Freight I plan delivery routes for 40 drivers.');
    await expect
      .element(
        page.getByText(
          'fillfree couldn’t keep your letter as it was. It holds until you leave this page. ' +
            'Code E149.',
        ),
      )
      .toBeVisible();
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: a paragraph couldn’t be kept in its place',
    });
  });
});
