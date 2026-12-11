import { PDFDocument } from 'pdf-lib';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { INTER_FOR_TESTS } from '../../documents/inter.fixture';
import { LINNEA } from '../../documents/resume.fixture';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Profile } from '../../profiles/profile';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { DocumentsPage, type DocumentServices } from './DocumentsPage';

/*
 * The Documents page, as someone about to apply sees their profile as a resume and saves its PDF,
 * with the profile and the faces in memory.
 */

let root: Root | undefined;

afterEach(() => {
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
  name: 'Pilotage roles',
  contact: {},
});

function show(overrides: Partial<DocumentServices> = {}) {
  const services: DocumentServices = {
    read: vi.fn(() => Promise.resolve(linnea)),
    faces: vi.fn(() => Promise.resolve(INTER_FOR_TESTS)),
    save: vi.fn(),
    addResume: vi.fn(),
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

const download = () => page.getByRole('button', { name: 'Download PDF' });

describe('the Documents page', () => {
  it('shows the profile in use as a resume, page by page, and saves its PDF under their name', async () => {
    const { save } = show();
    await expect.element(download()).toBeVisible();
    await expect.element(page.getByText('Plain · A4 · 2 pages')).toBeVisible();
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
    await expect.element(page.getByText('no resume yet.')).toBeVisible();
    await expect
      .element(page.getByText('set up a profile, and it shows here as a resume.'))
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'add your resume' }));
    expect(addResume).toHaveBeenCalledOnce();
  });

  it('with nothing in the profile to set, leads to the profile', async () => {
    show({ read: vi.fn(() => Promise.resolve(empty)) });
    await expect.element(page.getByText('nothing to show yet.')).toBeVisible();
    await expect
      .element(
        page.getByText(
          'add your name and what you’ve done to your profile, and your resume shows here.',
        ),
      )
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'open your profile' }));
    expect(location.hash).toBe('#/profiles');
  });

  it('says when the profile or its typeface can’t be read, with the code to report', async () => {
    for (const unread of [
      { read: vi.fn(() => Promise.reject(new Error('Not read'))) },
      { faces: vi.fn(() => Promise.reject(new Error('Not read'))) },
    ]) {
      show(unread);
      await expect
        .element(
          page.getByText('fillfree couldn’t show your resume. Reload the page to try again.'),
        )
        .toBeVisible();
      await expectReportIt('E139', 'documents');
      expect(page.getByRole('button', { name: 'Download PDF' }).query()).toBeNull();
      root?.unmount();
      document.body.replaceChildren();
    }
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
  });

  it('holds the resume’s place while it loads', async () => {
    show({ read: vi.fn(() => new Promise<never>(() => undefined)) });
    await expect.element(page.getByRole('status')).toHaveTextContent('Loading your resume');
    await expect
      .element(page.getByText('Your profile as a resume, ready to send.', { exact: false }))
      .toBeVisible();
    expect(download().query()).toBeNull();
  });
});
