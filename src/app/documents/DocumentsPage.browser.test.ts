import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import { pdfOf } from '../../documents/pdf';
import { SOURCE_SERIF_FOR_TESTS } from '../../documents/source-serif.fixture';
import { LINNEA } from '../../documents/resume.fixture';
import { A4, pagesOf } from '../../documents/pages';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { TEMPLATES } from '../../documents/templates';
import type { Typeface } from '../../documents/typefaces';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { readDocx } from '../../resume/docx';
import { readZipEntry } from '../../resume/zip';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { withMotion } from '../../ui/browser-test-motion';
import heads from '../page-head.module.css';
import shell from '../shell.module.css';
import { DocumentsPage, type DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { NO_PROFILE, NOTHING_SET, resumeSentence } from './head-words';
import { NO_LETTERS } from './letters.fixture';
import { SAMPLE_RESUME } from './sample-resume';
import type { Tailorings } from './tailorings';

/*
 * The Documents page, as someone about to apply sees their profile as a resume and saves its PDF,
 * with the profile and the faces in memory.
 */

/** What's logged as each test runs. */
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

GlobalWorkerOptions.workerSrc = worker;

let root: Root | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

const linnea = Profile.parse(LINNEA);

/** A profile with nothing in it to set. */
const empty = Profile.parse({
  id: 'p2',
  createdAt: 2,
  updatedAt: 2,
  name: 'Harbour office roles',
  contact: {},
});

/** Another of Linnea's profiles, for roles as a deck officer. */
const deck = Profile.parse({
  ...LINNEA,
  id: 'deck',
  name: 'Deck officer roles',
  headline: 'Chief officer on passenger ferries',
});

const namesOf = (...profiles: Profile[]) => profiles.map(({ id, name }) => ({ id, name }));

/** The page's tailorings, with the jobs each profile is tailored to; nothing else is asked here. */
const tailoredTo = (forJobs: Tailorings['forJobs']): Tailorings => ({
  open: vi.fn(() => Promise.resolve(undefined)),
  ask: vi.fn(() => Promise.reject(new Error('Nothing is asked on this page.'))),
  choose: vi.fn(() => Promise.resolve(true)),
  wayIn: vi.fn(() => Promise.resolve(undefined)),
  forJobs,
});

function show(overrides: Partial<DocumentServices> = {}) {
  const services: DocumentServices = {
    read: vi.fn(() => Promise.resolve(linnea)),
    list: vi.fn(() => Promise.resolve(namesOf(linnea))),
    open: vi.fn((id: string) =>
      Promise.resolve([linnea, deck].find((one) => one.id === id) ?? null),
    ),
    faces: vi.fn((typeface: Typeface) =>
      Promise.resolve(typeface === 'inter' ? INTER_FOR_TESTS : SOURCE_SERIF_FOR_TESTS),
    ),
    chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('plain')),
    keepTemplate: vi.fn(() => Promise.resolve()),
    save: vi.fn(),
    addResume: vi.fn(),
    openProfile: vi.fn(),
    job: vi.fn(() => Promise.resolve(undefined)),
    tailorings: tailoredTo(vi.fn(() => Promise.resolve([]))),
    storyNames: vi.fn(() => Promise.resolve(new Map<string, string>())),
    letters: NO_LETTERS,
    posting: vi.fn(() => Promise.resolve(undefined)),
    ...overrides,
  };
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(DocumentsPage, services));
  });
  return services;
}

// The PDF as it's made, for a test to hold it while the Word file is made.
vi.mock('../../documents/pdf', { spy: true });

const download = () => page.getByRole('button', { name: 'Download PDF' });
const downloadWord = () => page.getByRole('button', { name: 'Download Word' });
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** A Word file's part, as text. */
async function partOf(docx: Uint8Array, name: string): Promise<string> {
  const bytes = await readZipEntry(docx, name);
  if (bytes === undefined) throw new Error(`No ${name}`);
  return new TextDecoder().decode(bytes);
}
const picker = () => page.getByRole('radiogroup', { name: 'Template' });
const card = (name: string) => page.getByRole('radio', { name });
/** A card's name, where a click goes, as the radio itself is hidden for the card to show. */
const cardName = (name: string) => picker().getByText(name, { exact: true });
const showAll = () => page.getByRole('button', { name: 'Show all 10 templates' });
/** The cards shown, by their names, in order. */
const shownCards = () =>
  picker()
    .getByRole('radio')
    .elements()
    .map((radio) => radio.getAttribute('value'));
/** The rows the shown cards make, as many cards as are level with the first. */
function rowsOf() {
  const tops = picker()
    .getByRole('radio')
    .elements()
    .map((radio) => Math.round(radio.closest('label')?.getBoundingClientRect().top ?? 0));
  const perRow = tops.filter((top) => top === tops[0]).length;
  return { perRow, rows: new Set(tops).size };
}

/** The pages a page is one of: its sheet's column. */
function sheetsOf(page: Element): Element {
  const sheets = page.parentElement?.parentElement;
  if (sheets === null || sheets === undefined) throw new Error('A page out of its sheets');
  return sheets;
}

/** Whether the first page has Banner's navy band behind its header. */
const banded = () =>
  [
    ...page
      .getByRole('group', { name: /^Page 1 of / })
      .element()
      .querySelectorAll('rect'),
  ].some((rect) => rect.style.fill === 'rgb(31, 59, 87)');

/**
 * How long every card's page may take to be drawn: one template a task after the pages, about
 * 50 ms each in Firefox on a laptop and two to three times that on CI's runners. Less than
 * a test's own 5 seconds, for this to be what says so.
 */
const CARDS_DRAWN = { timeout: 3_000 };

/** The pages drawn on the picker's cards so far. */
const cardPages = () =>
  [...picker().element().querySelectorAll('svg')].filter((svg) => svg.querySelector('text'));

/** Whether a PDF sets any colour but black, as Banner's band and headings are. */
async function coloured(bytes: Uint8Array): Promise<boolean> {
  const task = getDocument({ data: bytes.slice() });
  try {
    const pdf = await task.promise;
    const { fnArray } = await (await pdf.getPage(1)).getOperatorList();
    return fnArray.includes(OPS.setFillRGBColor);
  } finally {
    await task.destroy();
  }
}
/** The first family the name on page `svg` is drawn in, as the browser has it. */
const familyOf = (svg: Element) =>
  (getComputedStyle(svg.querySelector('text') ?? svg).fontFamily.split(',')[0] ?? '')
    .replace(/["']/g, '')
    .trim();

/** The fonts a PDF embeds, by name, without the prefix of a subset's name. */
async function fontsOf(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  return document.context.enumerateIndirectObjects().flatMap(([, object]) => {
    if (!(object instanceof PDFDict) || object.get(PDFName.of('Type')) !== PDFName.of('Font')) {
      return [];
    }
    const name = object.get(PDFName.of('BaseFont'));
    return name instanceof PDFName ? [name.decodeText().replace(/^[A-Z]{6}\+/u, '')] : [];
  });
}
const profileSelect = () => page.getByRole('button', { name: /\bProfile\b/u });

/** The page head's words, its heading's first. */
const headText = () => document.querySelector('header')?.textContent;

/**
 * The head over the resume shown, set in `template` on A4 and running to `pages`; with more than
 * one profile, it's `named`.
 */
const setAs = (template: string, pages: string, named?: string) =>
  `Documents${pages} to send.${resumeSentence(template, 'A4', named)}Download PDForDownload Word`;

/**
 * Puts the page shown in the dashboard beside its rail, as a page with a head is shown, so it's as
 * narrow as it gets.
 */
function besideTheRail() {
  const host = document.body.lastElementChild;
  if (host === null) throw new Error('No page shown');
  const frame = document.createElement('div');
  frame.className = shell['shell'] ?? '';
  const shown = document.createElement('main');
  shown.className = shell['headed'] ?? '';
  shown.append(host);
  frame.append(document.createElement('div'), shown);
  document.body.append(frame);
}

describe('the Documents page', () => {
  it('shows the profile in use as a resume, page by page, and saves its PDF under their name', async () => {
    const { save, faces } = show();
    await expect.element(download()).toBeVisible();
    await expect.poll(headText).toBe(setAs('Plain', '2 pages'));
    // Every typeface's faces, each template set in its own.
    expect(
      vi
        .mocked(faces)
        .mock.calls.map(([typeface]) => typeface)
        .sort(),
    ).toEqual(['inter', 'source-serif']);
    // With one profile there's nothing to choose, and nothing it lacks.
    expect(profileSelect().query()).toBeNull();
    expect(
      page.getByRole('heading', { name: 'Some characters print as black bars' }).query(),
    ).toBeNull();
    expect(
      page
        .getByRole('group')
        .elements()
        .map((sheet) => sheet.getAttribute('aria-label')),
    ).toEqual(['Page 1 of 2', 'Page 2 of 2']);

    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    await expect
      .element(
        page.getByText(
          'PDF made: Linnea Haverkamp resume.pdf. Look for it in your browser’s downloads.',
        ),
      )
      .toBeVisible();
    const [name, bytes, type] = vi.mocked(save).mock.calls[0] ?? [];
    expect([name, type]).toEqual(['Linnea Haverkamp resume.pdf', 'application/pdf']);
    if (bytes === undefined) throw new Error('nothing saved');
    const saved = await PDFDocument.load(bytes, { updateMetadata: false });
    expect([saved.getPageCount(), saved.getTitle()]).toEqual([2, 'Linnea Haverkamp']);
  });

  it('without a profile, offers to add a resume, whether or not the typeface is read', async () => {
    const { addResume } = show({
      read: vi.fn(() => Promise.resolve(null)),
      faces: vi.fn(() => Promise.reject(new Error('Not read here'))),
    });
    await expect.element(page.getByText('no resume yet.', { exact: true })).toBeVisible();
    expect(headText()).toBe(`Documentsno resume yet.${NO_PROFILE}Add your resume`);
    await userEvent.click(page.getByRole('button', { name: 'Add your resume' }));
    expect(addResume).toHaveBeenCalledOnce();
    // Without the faces, no made-up resume either.
    expect(picker().query()).toBeNull();
  });

  it('without a profile, sets a made-up resume in the template kept, marked as one', async () => {
    const { keepTemplate, save } = show({
      read: vi.fn(() => Promise.resolve(null)),
      chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('banner')),
    });
    await expect.element(page.getByText('A made-up resume, till yours is in.')).toBeVisible();
    expect(headText()).toBe(`Documentsno resume yet.${NO_PROFILE}Add your resume`);
    await expect.element(card('Banner')).toBeChecked();
    expect(banded()).toBe(true);
    // "Sample" on its page, and nothing to download it with.
    const sheet = page.getByRole('group', { name: 'Page 1 of 1' }).element().parentElement;
    expect(sheet?.textContent).toMatch(/^Sample/u);
    expect(page.getByRole('button', { name: /^Download/u }).elements()).toHaveLength(0);
    await userEvent.click(showAll());
    await vi.waitFor(() => {
      expect(cardPages()).toHaveLength(10);
    }, CARDS_DRAWN);
    for (const drawn of cardPages()) expect(drawn.textContent).toContain('Robin Hale');

    // A pick is kept, for the first resume in.
    await userEvent.click(cardName('Plain'));
    await expect.element(card('Plain')).toBeChecked();
    expect(banded()).toBe(false);
    expect(keepTemplate).toHaveBeenCalledExactlyOnceWith('plain');
    expect(save).not.toHaveBeenCalled();
  });

  it('starts the made-up resume’s line at its page’s left, on the widest desk', async () => {
    try {
      await page.viewport(1_920, 1_000);
      show({ read: vi.fn(() => Promise.resolve(null)) });
      besideTheRail();
      const line = page.getByText('A made-up resume, till yours is in.');
      await expect.element(line).toBeVisible();
      const sheet = page.getByRole('group', { name: 'Page 1 of 1' });
      await expect.element(sheet).toBeVisible();
      const left = (element: Element) => element.getBoundingClientRect().left;
      expect(Math.abs(left(line.element()) - left(sheet.element()))).toBeLessThanOrEqual(1.5);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('sets the made-up resume on one page of A4, as the sheet held while it loads', () => {
    const faces = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };
    for (const template of TEMPLATE_IDS) {
      const { layout, flows } = TEMPLATES[template].set(SAMPLE_RESUME, faces);
      const { pages } = pagesOf(layout, flows);
      expect([template, pages.length, pages[0]?.paper]).toEqual([template, 1, A4]);
    }
  });

  it('with nothing in the profile to set, leads to the profile', async () => {
    const { openProfile } = show({
      read: vi.fn(() => Promise.resolve(empty)),
      list: vi.fn(() => Promise.resolve(namesOf(empty))),
    });
    await expect.element(page.getByText('nothing to show yet.', { exact: true })).toBeVisible();
    expect(headText()).toBe(`Documentsnothing to show yet.${NOTHING_SET}Open your profile`);
    // Nothing to set, so no template to choose, and nothing to download.
    expect(picker().query()).toBeNull();
    expect(download().query()).toBeNull();
    await userEvent.click(page.getByRole('button', { name: 'Open your profile' }));
    expect(openProfile).toHaveBeenCalledWith('p2');
  });

  it('with more than one profile, shows the one chosen, and says which forms get', async () => {
    const { open } = show({ list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))) });
    await expect.element(profileSelect()).toHaveTextContent('Pilotage roles');
    await expect.element(page.getByText('Forms get this one.')).toBeVisible();
    // The head names the one shown.
    await expect
      .poll(headText)
      .toContain('Your Pilotage roles profile as a resume, in Plain on A4 paper.');

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect
      .element(page.getByRole('group', { name: 'Page 1 of 2' }))
      .toMatchTextContent('Chief officer on passenger ferries');
    await expect.element(page.getByText('Forms get Pilotage roles.')).toBeVisible();
    await expect
      .poll(headText)
      .toContain('Your Deck officer roles profile as a resume, in Plain on A4 paper.');
    expect(open).toHaveBeenCalledWith('deck');
  });

  it('lists the jobs the profile shown is tailored to, above its resume', async () => {
    const forJobs = vi.fn((profile: Profile) =>
      Promise.resolve(
        profile.id === linnea.id
          ? [{ jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 1 }]
          : [{ jobId: 'job-2', title: 'Chief Officer', company: 'Northwind Freight', at: 1 }],
      ),
    );
    show({
      list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))),
      tailorings: tailoredTo(forJobs),
    });
    const list = page.getByRole('region', { name: 'For a job' });
    await expect
      .element(list.getByRole('link', { name: 'Harbour Pilot, Harbour Ferries' }))
      .toBeVisible();
    const [listed] = list.elements();
    const [first] = page.getByRole('group', { name: 'Page 1 of 2' }).elements();
    expect(listed?.compareDocumentPosition(first ?? listed)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect
      .element(list.getByRole('link', { name: 'Chief Officer, Northwind Freight' }))
      .toBeVisible();
    expect(list.getByRole('link').elements()).toHaveLength(1);
    expect(forJobs).toHaveBeenLastCalledWith(deck);
  });

  it('lists the jobs with a letter among those tailored to, the newest first', async () => {
    const written = vi.fn((profile: Profile) =>
      Promise.resolve(
        profile.id === linnea.id
          ? [
              { jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 50 },
              { jobId: 'job-3', title: 'Pilot Trainee', company: 'Harbour Ferries', at: 200 },
            ]
          : [],
      ),
    );
    show({
      list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))),
      tailorings: tailoredTo(
        vi.fn(() =>
          Promise.resolve([
            { jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 100 },
          ]),
        ),
      ),
      letters: { ...NO_LETTERS, forJobs: written },
    });
    const rows = page.getByRole('region', { name: 'For a job' }).getByRole('listitem');
    await expect
      .element(rows.nth(0).getByRole('link', { name: 'Pilot Trainee, Harbour Ferries' }))
      .toHaveAttribute('href', '#/documents/job-3/letter');
    await expect
      .element(rows.nth(1).getByRole('link', { name: 'Harbour Pilot, Harbour Ferries' }))
      .toHaveAttribute('href', '#/documents/job-1');
    await expect.element(rows.nth(1)).toMatchTextContent(/· Cover letter$/u);

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect.element(rows.nth(0)).toMatchTextContent(/^Harbour Pilot/u);
    expect(rows.elements()).toHaveLength(1);
    expect(written).toHaveBeenLastCalledWith(deck);
  });

  it('says it couldn’t read what’s made for a job, the resume whole, where either can’t be', async () => {
    const jobs = [{ jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 100 }];
    const fails = () => Promise.reject(new Error('Not read'));
    for (const [resumes, letters] of [
      [fails, () => Promise.resolve([])],
      // A list of the one kind would say there were none of the other.
      [() => Promise.resolve(jobs), fails],
    ] as const) {
      show({
        tailorings: tailoredTo(vi.fn(resumes)),
        letters: { ...NO_LETTERS, forJobs: letters },
      });
      await expect
        .element(page.getByText('fillfree couldn’t read the resumes and letters made for a job.'))
        .toBeVisible();
      await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
      await expect
        .element(page.getByRole('group', { name: 'Page 1 of 2' }))
        .toMatchTextContent('Harbour pilot and deck officer');
      expect(page.getByRole('heading', { name: 'For a job' }).elements()).toHaveLength(0);
      expect(logged).toContainEqual({
        level: 'warn',
        message: 'Documents: the jobs with a resume or a letter of their own couldn’t be read',
      });
      root?.unmount();
      document.body.replaceChildren();
      logged = [];
    }
  });

  it('keeps the profile shown where another can’t be read, and says so', async () => {
    show({
      list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))),
      open: vi.fn(() => Promise.reject(new Error('Not read'))),
    });
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect
      .element(
        page.getByText('fillfree couldn’t show that profile’s resume. Try again. Code E141.'),
      )
      .toBeVisible();
    await expect.element(profileSelect()).toHaveTextContent('Pilotage roles');
    await expect
      .element(page.getByRole('group', { name: 'Page 1 of 2' }))
      .toMatchTextContent('Harbour pilot and deck officer');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a profile couldn’t be opened as a resume',
    });
  });

  it('names the characters the typeface lacks, leads to the profile, and still saves', async () => {
    const lacking = Profile.parse({ ...LINNEA, headline: 'Pilot 一二三四五六七八九十' });
    const { openProfile, save } = show({ read: vi.fn(() => Promise.resolve(lacking)) });
    await expect
      .element(page.getByRole('heading', { name: 'Some characters print as black bars' }))
      .toBeVisible();
    await expect
      .element(
        page.getByText(
          'This resume’s font doesn’t have 一 二 三 四 五 六 七 八 and 2 more. Change them in your profile.',
        ),
      )
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Open your profile' }));
    expect(openProfile).toHaveBeenCalledWith('linnea');
    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
  });

  it('says when the profile or a typeface can’t be read, with the code to report', async () => {
    const fontsUnread = {
      level: 'warn',
      message: 'Documents: the resume’s fonts couldn’t be read',
    };
    for (const [unread, cause] of [
      [
        { read: vi.fn(() => Promise.reject(new Error('Not read'))) },
        { level: 'error', message: 'Documents: the resume couldn’t be opened' },
      ],
      [{ faces: vi.fn(() => Promise.reject(new Error('Not read'))) }, fontsUnread],
      // Any typeface: every template is offered, each in its own.
      [
        {
          faces: vi.fn((typeface: Typeface) =>
            typeface === 'inter'
              ? Promise.resolve(INTER_FOR_TESTS)
              : Promise.reject(new Error('Not read')),
          ),
        },
        fontsUnread,
      ],
    ] as const) {
      show(unread);
      await expect.element(page.getByText('fillfree couldn’t show your resume.')).toBeVisible();
      await expectReportIt('E139', 'documents');
      expect(page.getByRole('button', { name: 'Download PDF' }).query()).toBeNull();
      expect(downloadWord().query()).toBeNull();
      expect(logged).toContainEqual(cause);
      logged = [];
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('saves the resume as a Word file under their name, titled with it', async () => {
    const { save } = show();
    await userEvent.click(downloadWord());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    await expect
      .element(
        page.getByText(
          'Word file made: Linnea Haverkamp resume.docx. Look for it in your browser’s downloads.',
        ),
      )
      .toBeVisible();
    const [name, bytes, type] = vi.mocked(save).mock.calls[0] ?? [];
    expect([name, type]).toEqual(['Linnea Haverkamp resume.docx', WORD]);
    if (bytes === undefined) throw new Error('nothing saved');
    const [first] = await readDocx(bytes);
    expect(first).toEqual({ text: 'Linnea Haverkamp', heading: true, bold: true });
    expect(await partOf(bytes, 'docProps/core.xml')).toContain(
      '<dc:title>Linnea Haverkamp</dc:title>',
    );
  });

  it('keeps each download pending until its own file is made', async () => {
    let made: (bytes: Uint8Array) => void = () => undefined;
    vi.mocked(pdfOf).mockImplementationOnce(
      () =>
        new Promise<Uint8Array>((done) => {
          made = done;
        }),
    );
    const { save } = show();
    await userEvent.click(download());
    const making = page.getByRole('button', { name: 'Making it' });
    await expect.element(making).toHaveAttribute('data-pending', 'true');
    await userEvent.click(downloadWord());
    await expect
      .element(page.getByText('Word file made: Linnea Haverkamp resume.docx.', { exact: false }))
      .toBeVisible();
    // The PDF is still being made, so its button still can't be pressed again.
    await expect.element(making).toHaveAttribute('data-pending', 'true');
    const made_ = page.getByRole('button', { name: 'Downloaded' });
    expect(made_.element().hasAttribute('data-pending')).toBe(false);

    made(new TextEncoder().encode('%PDF-'));
    await expect
      .element(page.getByText('PDF made: Linnea Haverkamp resume.pdf.', { exact: false }))
      .toBeVisible();
    await expect.element(making).not.toBeInTheDocument();
    expect(vi.mocked(save).mock.calls.map(([name]) => name)).toEqual([
      'Linnea Haverkamp resume.docx',
      'Linnea Haverkamp resume.pdf',
    ]);
  });

  it('says when the Word file can’t be saved, and the pages stay', async () => {
    show({
      save: vi.fn(() => {
        throw new Error('Not saved');
      }),
    });
    await userEvent.click(downloadWord());
    await expect
      .element(page.getByText('fillfree couldn’t make the Word file. Try again. Code E143.'))
      .toBeVisible();
    expect(page.getByRole('group').elements()).toHaveLength(2);
    await expect.element(downloadWord()).toBeEnabled();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a Word file couldn’t be made',
    });
  });

  it('says when the PDF can’t be saved, and the pages stay', async () => {
    show({
      save: vi.fn(() => {
        throw new Error('Not saved');
      }),
    });
    await userEvent.click(download());
    await expect
      .element(page.getByText('fillfree couldn’t make the PDF. Try again. Code E140.'))
      .toBeVisible();
    expect(page.getByRole('group').elements()).toHaveLength(2);
    await expect.element(download()).toBeEnabled();
    expect(logged).toContainEqual({ level: 'error', message: 'Documents: a PDF couldn’t be made' });
  });

  it('holds the resume’s place while it loads', async () => {
    show({ read: vi.fn(() => new Promise<never>(() => undefined)) });
    await expect.element(page.getByRole('status')).toHaveTextContent('Loading your resume');
    // The head holds its line's place until the pages are set.
    expect(headText()).toBe('Documents');
    expect(download().query()).toBeNull();
    expect(downloadWord().query()).toBeNull();
  });

  it('puts the pages beside the profile, its jobs and the templates from 1280px, and under them below', async () => {
    await page.viewport(1_280, 900);
    const first = page.getByRole('group', { name: 'Page 1 of 2' });
    const jobs = page.getByRole('region', { name: 'For a job' });
    const box = (element: Element) => element.getBoundingClientRect();
    try {
      show({
        list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))),
        tailorings: tailoredTo(
          vi.fn(() =>
            Promise.resolve([
              { jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 1 },
            ]),
          ),
        ),
      });
      besideTheRail();
      await expect.element(first).toBeVisible();
      await expect.element(jobs).toBeVisible();

      const sheet = box(first.element());
      // From the body's top, beside the rest, at about its whole width.
      expect(sheet.top).toBeLessThan(box(profileSelect().element()).top);
      for (const before of [profileSelect(), jobs, picker()]) {
        expect(sheet.left).toBeGreaterThan(box(before.element()).right);
      }
      expect(sheet.width).toBeGreaterThan(660);
      // A card a row, as wide as the column at least 240px gives it.
      const plain = card('Plain').element().closest('label');
      if (!plain) throw new Error('No card for Plain.');
      expect(box(cardName('Banner').element()).top).toBeGreaterThan(box(plain).bottom);
      expect(box(plain).width).toBeGreaterThanOrEqual(240);
    } finally {
      await page.viewport(414, 896);
    }
    // Under 1280px, the pages after the picker.
    await expect
      .poll(() => box(first.element()).top)
      .toBeGreaterThan(box(picker().element()).bottom);
    // At the picker's left, inside the sheet's hairline edge.
    const inset = box(first.element()).left - box(picker().element()).left;
    expect(inset).toBeGreaterThanOrEqual(0);
    expect(inset).toBeLessThanOrEqual(1);
  });

  it('lays the pages on a desk out to the card’s edges, in the middle of it, beside the rest and under it', async () => {
    const first = page.getByRole('group', { name: 'Page 1 of 2' });
    const box = (element: Element) => element.getBoundingClientRect();
    try {
      await page.viewport(1_920, 1_000);
      show();
      besideTheRail();
      await expect.element(first).toBeVisible();
      const desk = first.element().closest(`.${styles['pages'] ?? ''}`);
      const card = desk?.closest(`.${heads['body'] ?? ''}`);
      if (!desk || !card) throw new Error('No desk in a card.');

      for (const width of [1_920, 1_280, 1_100]) {
        await page.viewport(width, 1_000);
        const [on, round, sheet] = [desk, card, first.element()].map(box);
        if (!on || !round || !sheet) throw new Error('Nothing to measure.');
        const at = String(width);
        expect(Math.abs(on.right - round.right), at).toBeLessThanOrEqual(0.5);
        expect(Math.abs(on.bottom - round.bottom), at).toBeLessThanOrEqual(0.5);
        // Beside the rest it starts at the card's top; under it, at the card's side.
        if (width >= 1_280) expect(Math.abs(on.top - round.top), at).toBeLessThanOrEqual(0.5);
        else expect(Math.abs(on.left - round.left), at).toBeLessThanOrEqual(0.5);
        const [before, after] = [sheet.left - on.left, on.right - sheet.right];
        expect(before, at).toBeGreaterThanOrEqual(28);
        expect(Math.abs(before - after), at).toBeLessThanOrEqual(1.5);
      }
      // Its own colour, not the card's: white paper shows on it.
      expect(getComputedStyle(desk).backgroundColor).not.toBe(
        getComputedStyle(card).backgroundColor,
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1_100);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('keeps the profile and its jobs at the page’s width from 1280px where there are no pages', async () => {
    await page.viewport(1_280, 900);
    try {
      show({
        read: vi.fn(() => Promise.resolve(empty)),
        list: vi.fn(() => Promise.resolve(namesOf(empty, linnea))),
        tailorings: tailoredTo(
          vi.fn(() =>
            Promise.resolve([
              { jobId: 'job-1', title: 'Harbour Pilot', company: 'Harbour Ferries', at: 1 },
            ]),
          ),
        ),
      });
      besideTheRail();
      const jobs = page.getByRole('region', { name: 'For a job' });
      await expect.element(jobs).toBeVisible();
      expect(jobs.element().getBoundingClientRect().width).toBeGreaterThan(600);
    } finally {
      await page.viewport(414, 896);
    }
  });
});

describe('the template picker', () => {
  it('shows four cards beside the pages, the chosen one among them, and the rest at “Show all”, which stays open', async () => {
    await page.viewport(1_280, 900);
    try {
      const { keepTemplate } = show({
        chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('shaded')),
      });
      besideTheRail();
      await expect.element(card('Shaded')).toBeChecked();
      // A card a row beside the pages, four of them, the last place given to the chosen one
      // further on.
      const { perRow, rows } = rowsOf();
      expect(perRow).toBe(1);
      expect(rows).toBe(4);
      const ids = shownCards();
      expect(ids).toHaveLength(4);
      expect(ids.at(-1)).toBe('shaded');
      expect(ids.slice(0, -1)).toEqual(TEMPLATE_IDS.slice(0, 3));

      // "Show all" under the cards, naming how many there are.
      const more = showAll();
      await expect.element(more).toHaveAttribute('aria-expanded', 'false');
      expect(more.element().getBoundingClientRect().top).toBeGreaterThan(
        picker().element().getBoundingClientRect().bottom,
      );
      await userEvent.click(more);
      expect(shownCards()).toEqual(TEMPLATE_IDS);
      const fewer = page.getByRole('button', { name: 'Show fewer' });
      await expect.element(fewer).toHaveFocus();
      await expect.element(fewer).toHaveAttribute('aria-expanded', 'true');

      // Choosing one leaves it open; folded again, the new choice takes the last place.
      await userEvent.click(cardName('Editorial'));
      await expect.poll(headText).toMatch(/ in Editorial on /u);
      expect(keepTemplate).toHaveBeenCalledExactlyOnceWith('editorial');
      expect(shownCards()).toEqual(TEMPLATE_IDS);
      await userEvent.click(fewer);
      expect(shownCards().at(-1)).toBe('editorial');
      expect(shownCards()).toHaveLength(4);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('folds to four cards beside the pages and to two rows across the page', async () => {
    await page.viewport(1_280, 900);
    try {
      show();
      besideTheRail();
      await expect.element(card('Plain')).toBeChecked();
      const wide = rowsOf();
      expect(wide.rows).toBe(4);
      // Under 1280px the picker runs across the page, more cards a row, in two rows.
      await page.viewport(1_000, 900);
      await expect.poll(() => rowsOf().perRow).toBeGreaterThan(wide.perRow);
      expect(rowsOf().rows).toBe(2);
      expect(shownCards()).toHaveLength(rowsOf().perRow * 2);
      expect(shownCards()).toEqual(TEMPLATE_IDS.slice(0, rowsOf().perRow * 2));
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('sets the resume in the template kept, each card the person’s first page in its own', async () => {
    show({ chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('banner')) });
    await expect.poll(headText).toBe(setAs('Banner', '2 pages'));
    await expect.element(card('Banner')).toBeChecked();
    await expect.element(card('Plain')).not.toBeChecked();
    expect(banded()).toBe(true);
    // Drawn after the pages, each a picture hidden from assistive tech: the pages say the same.
    await userEvent.click(showAll());
    await vi.waitFor(() => {
      expect(cardPages()).toHaveLength(10);
    }, CARDS_DRAWN);
    for (const drawn of cardPages()) {
      expect(drawn.getAttribute('aria-hidden')).toBe('true');
      expect(drawn.textContent).toContain('Linnea Haverkamp');
    }
  });

  it('sets the pages, the line and the files in the one chosen, and keeps it', async () => {
    const { keepTemplate, save } = show();
    await expect.element(card('Plain')).toBeChecked();
    expect(banded()).toBe(false);
    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    const plainBytes = vi.mocked(save).mock.calls[0]?.[1];
    if (plainBytes === undefined) throw new Error('nothing saved');
    expect(await coloured(plainBytes)).toBe(false);

    await userEvent.click(cardName('Banner'));
    await expect.poll(headText).toBe(setAs('Banner', '2 pages'));
    await expect.element(card('Banner')).toBeChecked();
    expect(banded()).toBe(true);
    expect(keepTemplate).toHaveBeenCalledExactlyOnceWith('banner');

    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2);
    });
    const bannerBytes = vi.mocked(save).mock.calls[1]?.[1];
    if (bannerBytes === undefined) throw new Error('nothing saved');
    expect(await coloured(bannerBytes)).toBe(true);

    await userEvent.click(downloadWord());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledTimes(3);
    });
    const bannerWord = vi.mocked(save).mock.calls[2]?.[1];
    if (bannerWord === undefined) throw new Error('nothing saved');
    // Banner's band, behind its header.
    expect(await partOf(bannerWord, 'word/document.xml')).toContain('w:fill="1F3B57"');
  });

  it('sets Classic’s pages, its card and its PDF in Source Serif 4', async () => {
    const { save } = show({ chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('classic')) });
    await expect.poll(headText).toMatch(/ in Classic on A4 paper\./u);
    await expect.element(card('Classic')).toBeChecked();
    const first = page.getByRole('group', { name: /^Page 1 of / }).element();
    expect(familyOf(first.querySelector('svg') ?? first)).toBe('fillfree document serif');
    await userEvent.click(showAll());
    await vi.waitFor(() => {
      expect(cardPages()).toHaveLength(10);
    }, CARDS_DRAWN);
    expect(cardPages().map(familyOf)).toEqual([
      'fillfree document',
      'fillfree document',
      'fillfree document',
      'fillfree document serif',
      'fillfree document',
      'fillfree document',
      'fillfree document',
      'fillfree document',
      'fillfree document serif',
      'fillfree document',
    ]);
    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    const bytes = vi.mocked(save).mock.calls[0]?.[1];
    if (bytes === undefined) throw new Error('nothing saved');
    const fonts = await fontsOf(bytes);
    expect(fonts.length).toBeGreaterThan(0);
    expect(fonts.filter((name) => !name.startsWith('SourceSerif4'))).toEqual([]);
  });

  it('sets Editorial’s name and headings in Source Serif 4, and the rest in Inter', async () => {
    const { save } = show({
      chosenTemplate: vi.fn(() => Promise.resolve<TemplateId>('editorial')),
    });
    await expect.poll(headText).toMatch(/ in Editorial on A4 paper\./u);
    const first = page.getByRole('group', { name: /^Page 1 of / }).element();
    const familyNamed = (text: string) => {
      const run = [...first.querySelectorAll('text')].find((each) => each.textContent === text);
      return run === undefined ? '' : familyOf(run);
    };
    expect(
      ['Linnea Haverkamp', 'Harbour pilot and deck officer', 'Summary'].map(familyNamed),
    ).toEqual(['fillfree document serif', 'fillfree document', 'fillfree document serif']);
    await userEvent.click(download());
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    const bytes = vi.mocked(save).mock.calls[0]?.[1];
    if (bytes === undefined) throw new Error('nothing saved');
    // Each embedded face's name, without the number pdf-lib gives it.
    const faces = (await fontsOf(bytes)).map((name) => name.replace(/-\d+$/u, ''));
    expect(new Set(faces)).toEqual(new Set(['Inter-Regular', 'Inter-Bold', 'SourceSerif4-Bold']));
  });

  it('moves between the templates with the arrow keys', async () => {
    const { keepTemplate } = show();
    await expect.element(card('Plain')).toBeChecked();
    card('Plain').element().focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(card('Banner')).toBeChecked();
    await expect.poll(headText).toBe(setAs('Banner', '2 pages'));
    await userEvent.keyboard('{ArrowLeft}');
    await expect.poll(headText).toBe(setAs('Plain', '2 pages'));
    expect(vi.mocked(keepTemplate).mock.calls).toEqual([['banner'], ['plain']]);
  });

  it('keeps the template chosen as another profile is shown', async () => {
    show({ list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))) });
    await userEvent.click(cardName('Banner'));
    await expect.poll(headText).toBe(setAs('Banner', '2 pages', 'Pilotage roles'));
    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect
      .element(page.getByRole('group', { name: 'Page 1 of 2' }))
      .toMatchTextContent(/Chief officer on passenger ferries/u);
    await expect.element(card('Banner')).toBeChecked();
    await expect.poll(headText).toBe(setAs('Banner', '2 pages', 'Deck officer roles'));
    expect(banded()).toBe(true);
  });

  it('fades the pages in where the others were as another template is chosen, still as it opens', async () => {
    await withMotion();
    show();
    const first = page.getByRole('group', { name: /^Page 1 of / });
    await expect.element(first).toBeVisible();
    const opened = sheetsOf(first.element());
    expect(getComputedStyle(first.element()).animationName).toBe('none');

    await userEvent.click(cardName('Banner'));
    await expect.poll(banded).toBe(true);
    // Its own pages, not the others' changed in place, what's on them fading in from part of the
    // way.
    const chosen = sheetsOf(first.element());
    expect(chosen).not.toBe(opened);
    expect(getComputedStyle(first.element()).animationName).not.toBe('none');
  });

  it('fades the made-up resume in as another template is picked, its "Sample" still', async () => {
    await withMotion();
    show({ read: vi.fn(() => Promise.resolve(null)) });
    const first = page.getByRole('group', { name: 'Page 1 of 1' });
    await expect.element(first).toBeVisible();
    expect(getComputedStyle(first.element()).animationName).toBe('none');

    await userEvent.click(cardName('Banner'));
    await expect.poll(banded).toBe(true);
    expect(getComputedStyle(first.element()).animationName).not.toBe('none');
    const mark = page.getByText('Sample', { exact: true }).element();
    expect(getComputedStyle(mark).animationName).toBe('none');
  });

  it('fades the pages in where the others were as another profile is shown', async () => {
    await withMotion();
    show({ list: vi.fn(() => Promise.resolve(namesOf(linnea, deck))) });
    const first = page.getByRole('group', { name: 'Page 1 of 2' });
    await expect.element(first).toBeVisible();
    const opened = sheetsOf(first.element());
    expect(getComputedStyle(first.element()).animationName).toBe('none');

    await userEvent.click(profileSelect());
    await userEvent.click(page.getByRole('option', { name: 'Deck officer roles' }));
    await expect.element(first).toMatchTextContent(/Chief officer on passenger ferries/u);
    const shown = sheetsOf(first.element());
    expect(shown).not.toBe(opened);
    expect(getComputedStyle(first.element()).animationName).not.toBe('none');
  });

  it('puts the template before back where the one chosen can’t be kept, and says so', async () => {
    show({ keepTemplate: vi.fn(() => Promise.reject(new Error('Not kept'))) });
    await userEvent.click(cardName('Banner'));
    await expect
      .element(page.getByText('fillfree couldn’t change your template. Try again. Code E142.'))
      .toBeVisible();
    await expect.element(card('Plain')).toBeChecked();
    await expect.poll(headText).toBe(setAs('Plain', '2 pages'));
    expect(banded()).toBe(false);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: the chosen template couldn’t be kept',
    });
  });

  it('says when the template chosen can’t set the resume, and another can still be chosen', async () => {
    vi.spyOn(TEMPLATES.banner, 'set').mockImplementation(() => {
      throw new Error('Not set');
    });
    show();
    await userEvent.click(cardName('Banner'));
    await expect.element(page.getByText('fillfree couldn’t show your resume.')).toBeVisible();
    await expectReportIt('E139', 'documents');
    expect(download().query()).toBeNull();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a resume couldn’t be set in banner',
    });
    await userEvent.click(cardName('Plain'));
    await expect.poll(headText).toBe(setAs('Plain', '2 pages'));
  });

  it('sets the resume in Plain where the template kept can’t be read', async () => {
    show({ chosenTemplate: vi.fn(() => Promise.reject(new Error('Not read'))) });
    await expect.poll(headText).toBe(setAs('Plain', '2 pages'));
    await expect.element(card('Plain')).toBeChecked();
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: the chosen template couldn’t be read',
    });
  });
});
