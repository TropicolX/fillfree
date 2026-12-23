import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDocument } from 'pdf-lib';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import { LINNEA } from '../../documents/resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from '../../documents/source-serif.fixture';
import type { TemplateId } from '../../documents/template-ids';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { KeptTailorings } from '../../tailoring/kept-tailorings';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { withMotion } from '../../ui/browser-test-motion';
import buttons from '../../ui/components/button.module.css';
import shell from '../shell.module.css';
import { DocumentsPage, type DocumentServices } from './DocumentsPage';
import { NOTHING_SET } from './head-words';
import { NO_LETTERS } from './letters.fixture';
import { tailorings } from './tailorings';

/*
 * The Documents page for one job, as someone about to apply makes their resume lead with what the
 * job asks: an invented job and posting, the made-up deck officer's profile, the real service and
 * store over the browser's IndexedDB, and no AI connected, so code's order is all there is.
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

const linnea = Profile.parse(LINNEA);
const deck = Profile.parse({ ...LINNEA, id: 'deck', name: 'Deck officer roles' });
/** A profile with nothing in it to set. */
const empty = Profile.parse({
  id: 'p2',
  createdAt: 2,
  updatedAt: 2,
  name: 'Harbour office roles',
  contact: {},
});

const JOB = Job.parse({
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'example',
  sourceId: 'job-1',
  title: 'Second Officer',
  company: 'Practice Studio',
  place: 'Ystad',
  listing: 'https://jobs.example.com/job-1',
});

const POSTING: KeptPosting = {
  jobId: 'job-1',
  from: 'example|job-1',
  stamp: 'b'.repeat(64),
  parts: [
    {
      headings: ['What you’ll bring'],
      lines: ['Crew training and electronic charts', 'Bridge watches on a passenger ferry'],
    },
  ],
};

interface World {
  /** Where the job has gone from the feed. */
  gone?: boolean;
  /** Its posting as kept: null where none is. */
  posting?: KeptPosting | null;
  profiles?: readonly Profile[];
  db?: AppDb;
  /** Where choosing can't be kept. */
  unkept?: boolean;
  faces?: DocumentServices['faces'];
  open?: DocumentServices['open'];
  chosenTemplate?: DocumentServices['chosenTemplate'];
  keepTemplate?: DocumentServices['keepTemplate'];
  /** Held until it settles, the job isn't read. */
  reading?: Promise<unknown>;
}

function freshDb() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return db;
}

function show({
  gone = false,
  posting = POSTING,
  profiles = [linnea],
  db = freshDb(),
  unkept = false,
  faces = (typeface) =>
    Promise.resolve(typeface === 'inter' ? INTER_FOR_TESTS : SOURCE_SERIF_FOR_TESTS),
  open,
  chosenTemplate = () => Promise.resolve<TemplateId>('plain'),
  keepTemplate = () => Promise.resolve(),
  reading = Promise.resolve(),
}: World = {}) {
  const store = new KeptTailorings(db);
  const kept = unkept
    ? {
        of: store.of.bind(store),
        keep: store.keep.bind(store),
        choose: () => Promise.reject(new Error('The database is closed.')),
        ofProfile: store.ofProfile.bind(store),
      }
    : store;
  const [inUse] = profiles;
  const job = gone ? undefined : JOB;
  const named = (id: string) => profiles.find((profile) => profile.id === id);
  const services: DocumentServices = {
    read: () => Promise.resolve(inUse ?? null),
    list: () => Promise.resolve(profiles.map(({ id, name }) => ({ id, name }))),
    open: open ?? ((id) => Promise.resolve(named(id) ?? null)),
    faces,
    chosenTemplate,
    keepTemplate,
    save: vi.fn(),
    addResume: vi.fn(),
    openProfile: vi.fn(),
    job: () => reading.then(() => job),
    posting: () => Promise.resolve(posting ?? undefined),
    tailorings: tailorings({
      inUse: () => Promise.resolve(inUse),
      profile: (id) => Promise.resolve(named(id)),
      profiles: () => Promise.resolve(profiles),
      entries: () => Promise.resolve([]),
      job: () => Promise.resolve(job),
      posting: () => Promise.resolve(posting ?? undefined),
      ais: () => Promise.resolve({ connected: [], spent: {} }),
      models: () => Promise.resolve(new Map()),
      ask: () => Promise.reject(new Error('No AI is connected here.')),
      takesAtMost: 60_000,
      kept,
    }),
    storyNames: () => Promise.resolve(new Map()),
    letters: NO_LETTERS,
  };
  location.hash = '#/documents/job-1';
  const host = document.createElement('div');
  host.style.width = '760px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(DocumentsPage, services));
  });
  return { store, db, save: services.save, openProfile: services.openProfile };
}

const downloadPdf = () => page.getByRole('button', { name: 'Download PDF' });
const downloadWord = () => page.getByRole('button', { name: 'Download Word' });
const line = (words: string) => page.getByText(words, { exact: true });

/** The resume's pages, as text, in the order they're set. */
const resumeText = () =>
  page
    .getByRole('group', { name: /^Page \d+ of/u })
    .elements()
    .map(({ textContent }) => textContent)
    .join(' ');

/**
 * Whether one thing comes before another on the resume, once it shows: two skills of the same
 * category, as the template sets each category's skills together.
 */
async function leads(first: string, then: string) {
  await expect.element(page.getByRole('group', { name: /^Page 1 of/u })).toBeVisible();
  const text = resumeText();
  return text.includes(first) && text.indexOf(first) < text.indexOf(then);
}

/** The switch in the row that says `words`, pressed by its label as a person presses it. */
const useIn = (words: string) =>
  page.getByRole('listitem').filter({ hasText: words }).getByText('Use this', { exact: true });

/**
 * Puts the page shown in the dashboard beside its rail, as it's shown there, so it's as wide as the
 * window leaves it.
 */
function besideTheRail() {
  const host = document.body.lastElementChild;
  if (!(host instanceof HTMLElement)) throw new Error('No page shown');
  host.style.width = '';
  const frame = document.createElement('div');
  frame.className = shell['shell'] ?? '';
  const shown = document.createElement('main');
  shown.className = shell['headed'] ?? '';
  shown.append(host);
  frame.append(document.createElement('div'), shown);
  document.body.append(frame);
}

describe('the Documents page for a job', () => {
  it('names the job, and opens on code’s order with each change in use', async () => {
    const { store } = show();
    await expect.element(page.getByText('Your resume for')).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Second Officer' })).toBeVisible();
    await expect.element(page.getByText('Practice Studio · Ystad')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Back to the job' }))
      .toHaveAttribute('href', '#/jobs/job-1');
    await expect.element(page.getByText('2 of 2 in use')).toBeVisible();

    // The skills the job asks for lead the resume, and the order is kept for next time.
    expect(await leads('Electronic charts', 'Pilotage')).toBe(true);
    const found = await store.of('job-1', linnea, POSTING.stamp);
    expect(found !== undefined && 'kept' in found && found.kept.on).toEqual([true, true]);
  });

  it('keeps a change as pressed, and the resume follows it', async () => {
    const db = freshDb();
    const { store } = show({ db });
    await expect.element(page.getByText('2 of 2 in use')).toBeVisible();
    await useIn('skills this job asks for').click();
    await expect.element(page.getByText('1 of 2 in use')).toBeVisible();
    await vi.waitFor(async () => {
      expect(await leads('Pilotage', 'Electronic charts')).toBe(true);
    });
    await vi.waitFor(async () => {
      const found = await store.of('job-1', linnea, POSTING.stamp);
      expect(found !== undefined && 'kept' in found && found.kept.on).toEqual([false, true]);
    });

    // Opened again, it's as they left it.
    root?.unmount();
    document.body.replaceChildren();
    show({ db });
    await expect.element(page.getByText('1 of 2 in use')).toBeVisible();
  });

  it('says where a choice can’t be kept, and holds it as pressed for the visit', async () => {
    show({ unkept: true });
    await expect.element(page.getByText('2 of 2 in use')).toBeVisible();
    await useIn('skills this job asks for').click();
    await expect
      .element(
        page.getByText(
          'fillfree couldn’t keep that choice for next time. It holds until you leave this page. Code E144.',
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText('1 of 2 in use')).toBeVisible();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: the tailored lines chosen couldn’t be kept',
    });
  });

  it('keeps the profile shown where another can’t be read, and says so', async () => {
    show({
      profiles: [linnea, deck],
      open: () => Promise.reject(new Error('Not read')),
    });
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: /\bProfile\b/u }));
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect
      .element(
        page.getByText('fillfree couldn’t show that profile’s resume. Try again. Code E141.'),
      )
      .toBeVisible();
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a job’s resume couldn’t be opened for another profile',
    });
  });

  it('sets it in Plain where the template kept can’t be read', async () => {
    show({ chosenTemplate: () => Promise.reject(new Error('Not read')) });
    await expect.element(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: the chosen template couldn’t be read',
    });
  });

  it('puts the template before back where the one chosen can’t be kept, and says so', async () => {
    show({ keepTemplate: () => Promise.reject(new Error('Not kept')) });
    await expect.element(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
    await userEvent.click(
      page.getByRole('radiogroup', { name: 'Template' }).getByText('Banner', { exact: true }),
    );
    await expect
      .element(page.getByText('fillfree couldn’t change your template. Try again. Code E142.'))
      .toBeVisible();
    await expect.element(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: the chosen template couldn’t be kept',
    });
  });

  it('fades its pages in where the others were as another template is chosen, still as it opens', async () => {
    await withMotion();
    show();
    const first = page.getByRole('group', { name: /^Page 1 of / });
    await expect.element(first).toBeVisible();
    // The pages a page is one of: its sheet's column.
    const sheets = () => first.element().parentElement?.parentElement;
    const opened = sheets();
    expect(getComputedStyle(first.element()).animationName).toBe('none');

    await userEvent.click(
      page.getByRole('radiogroup', { name: 'Template' }).getByText('Banner', { exact: true }),
    );
    await expect.element(page.getByRole('radio', { name: 'Banner' })).toBeChecked();
    const chosen = sheets();
    expect(chosen).not.toBe(opened);
    expect(getComputedStyle(first.element()).animationName).not.toBe('none');
  });

  it('puts the resume beside what’s chosen for it from 1280px, and under it below', async () => {
    await page.viewport(1_280, 900);
    const first = page.getByRole('group', { name: /^Page 1 of / });
    const changes = page.getByRole('region', { name: 'Changes' });
    const templates = page.getByRole('radiogroup', { name: 'Template' });
    const box = (element: Element) => element.getBoundingClientRect();
    try {
      show();
      besideTheRail();
      await expect.element(first).toBeVisible();
      await expect.element(changes).toBeVisible();

      // From the top of what's chosen for it, beside the changes and the templates.
      const sheet = box(first.element());
      expect(sheet.top).toBeLessThanOrEqual(box(changes.element()).top);
      for (const before of [changes, templates]) {
        expect(sheet.left).toBeGreaterThan(box(before.element()).right);
      }
      expect(sheet.width).toBeGreaterThan(520);
      // What it's for, with what's chosen, not over both.
      const lead = page.getByText(/^What you choose here makes this job’s resume\./u);
      expect(sheet.left).toBeGreaterThan(box(lead.element()).right);
      // The changes as wide as the side panel at least.
      expect(box(changes.element()).width).toBeGreaterThanOrEqual(380);

      // Under 1280px, the resume after the templates.
      await page.viewport(1_279, 900);
      await expect
        .poll(() => box(first.element()).top)
        .toBeGreaterThan(box(templates.element()).bottom);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('opens on the brand ground: what it’s for, the job, its pages at the right, its downloads', async () => {
    await page.viewport(1_280, 900);
    try {
      show();
      besideTheRail();
      const title = page.getByRole('heading', { level: 2, name: 'Second Officer' });
      await expect.element(title).toBeVisible();
      await expect.element(line('2 pages')).toBeVisible();
      const head = title.element().closest('header');
      if (head === null) throw new Error('No head');
      const box = (element: Element) => element.getBoundingClientRect();
      // What it's for over the title, the job's facts under it, and how it's set, in the
      // ground's muted text.
      for (const muted of ['Your resume for', 'Practice Studio · Ystad', 'Plain · A4']) {
        const said = line(muted).element();
        expect(head.contains(said)).toBe(true);
        expect(getComputedStyle(said).color).toBe('rgb(227, 230, 255)');
      }
      // Its pages at the right, level with the title, the number in the head's display size.
      const pages = line('2 pages').element();
      expect(head.contains(pages)).toBe(true);
      expect(box(pages).left).toBeGreaterThan(box(title.element()).right);
      expect(box(pages).top).toBeCloseTo(box(title.element()).top, -1);
      const number = pages.firstElementChild;
      expect(number && getComputedStyle(number).fontSize).toBe('40px');
      // Its ways: the PDF as the white pill, the Word file after "or"; none over the pages.
      expect(head.contains(downloadPdf().element())).toBe(true);
      expect(
        downloadPdf()
          .element()
          .classList.contains(buttons['cta'] ?? ''),
      ).toBe(true);
      expect(
        downloadWord()
          .element()
          .classList.contains(buttons['link'] ?? ''),
      ).toBe(true);
      expect(downloadPdf().elements()).toHaveLength(1);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('holds its title while it’s read, and keeps focus on it once it is', async () => {
    const { promise: reading, resolve: letGo } = Promise.withResolvers<undefined>();
    show({ reading });
    const loading = page.getByRole('heading', { level: 2, name: 'Loading this job’s resume' });
    await expect.element(loading).toBeVisible();
    const held = loading.element();
    if (!(held instanceof HTMLElement)) throw new Error('No title');
    held.focus();

    letGo(undefined);

    await expect
      .element(page.getByRole('heading', { level: 2, name: 'Second Officer' }))
      .toHaveFocus();
    expect(document.activeElement).toBe(held);
  });

  it('saves the resume as the changes in use make it, as a PDF, from its head', async () => {
    const { save } = show();
    await expect.element(page.getByText('2 of 2 in use')).toBeVisible();
    await useIn('skills this job asks for').click();
    await expect.element(page.getByText('1 of 2 in use')).toBeVisible();
    await vi.waitFor(async () => {
      expect(await leads('Pilotage', 'Electronic charts')).toBe(true);
    });

    const head = page.getByRole('heading', { level: 2, name: 'Second Officer' }).element();
    expect(head.closest('header')?.contains(downloadPdf().element())).toBe(true);
    await userEvent.click(downloadPdf());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    const [name, bytes, type] = vi.mocked(save).mock.calls[0] ?? [];
    expect([name, type]).toEqual(['Linnea Haverkamp resume.pdf', 'application/pdf']);
    if (bytes === undefined) throw new Error('Nothing was saved.');
    const saved = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(saved.getPageCount()).toBe(2);
    await expect
      .element(
        page.getByText(
          'PDF made: Linnea Haverkamp resume.pdf. Look for it in your browser’s downloads.',
        ),
      )
      .toBeVisible();
  });

  it('with nothing in the profile to set, says where to add it, and opens the profile', async () => {
    const { openProfile } = show({ profiles: [empty] });
    await expect.element(page.getByText(NOTHING_SET)).toBeVisible();
    const title = page.getByRole('heading', { level: 2, name: 'Second Officer' });
    const head = title.element().closest('header');
    if (head === null) throw new Error('No head');
    expect(head.contains(page.getByText(NOTHING_SET).element())).toBe(true);
    // Nothing to set, so no number, nothing to download and no template to choose.
    expect(downloadPdf().query()).toBeNull();
    expect(page.getByText(/^\d+ pages?$/u).query()).toBeNull();
    expect(page.getByRole('radiogroup', { name: 'Template' }).query()).toBeNull();
    await userEvent.click(page.getByRole('button', { name: 'Open your profile' }));
    expect(openProfile).toHaveBeenCalledWith('p2');
  });

  it('shows another profile’s resume for the job, and says which forms get', async () => {
    const { store } = show({ profiles: [linnea, deck] });
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: /\bProfile\b/u }));
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect.element(page.getByText('Forms get Pilotage roles.')).toBeVisible();
    await vi.waitFor(async () => {
      expect(await store.of('job-1', deck, POSTING.stamp)).toBeDefined();
    });
  });

  it('says the job has gone, with the way back to Documents', async () => {
    show({ gone: true });
    await expect.element(page.getByRole('heading', { name: 'That job isn’t here' })).toBeVisible();
    await expect.element(page.getByText('It may have gone from your feed.')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Back to Documents' }))
      .toHaveAttribute('href', '#/documents');
  });

  it('shows their resume as it is where the board gave only the title', async () => {
    show({ posting: { ...POSTING, parts: [] } });
    await expect.element(page.getByRole('heading', { name: 'Second Officer' })).toBeVisible();
    await expect
      .element(page.getByText('Its board gave only the title, so there’s nothing to tailor it to.'))
      .toBeVisible();
    expect(page.getByRole('switch').elements()).toHaveLength(0);
    // Their own order, as nothing changes it.
    expect(await leads('Pilotage', 'Electronic charts')).toBe(true);
  });

  it('says where its posting hasn’t been read, with their resume as it is', async () => {
    show({ posting: null });
    await expect.element(page.getByRole('heading', { name: 'Second Officer' })).toBeVisible();
    await expect
      .element(
        page.getByText('Its posting hasn’t been read yet, so there’s nothing to tailor it to.'),
      )
      .toBeVisible();
    expect(
      page.getByText('Its board gave only the title', { exact: false }).elements(),
    ).toHaveLength(0);
    expect(await leads('Pilotage', 'Electronic charts')).toBe(true);
  });

  it('with no profile, names the job and says where to add one', async () => {
    show({ profiles: [] });
    await expect.element(page.getByRole('heading', { name: 'Second Officer' })).toBeVisible();
    await expect
      .element(
        page.getByText(
          'Add your resume on the Profiles page, and it can be tailored to this job here.',
        ),
      )
      .toBeVisible();
  });

  it('says where it can’t be shown, with its code', async () => {
    show({ faces: () => Promise.reject(new Error('The faces couldn’t be read.')) });
    await expect
      .element(
        page.getByText('fillfree couldn’t show this job’s resume. Reload the page to try again.'),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Report it' }))
      .toHaveAttribute('href', '#/report?code=E145&step=documents');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a job’s resume couldn’t be opened',
    });
  });
});
