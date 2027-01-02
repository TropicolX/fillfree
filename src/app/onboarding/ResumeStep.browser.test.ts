import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { Profile } from '../../profiles/profile';
import type { ResumeSummary } from '../../resume/summary';
import { ending, motionEnds, withMotion } from '../../ui/browser-test-motion';
import type { Basics } from './basics';
import paperStyles from './own-paper.module.css';
import { ResumeStep, type ResumeState } from './ResumeStep';
import { TOO_BIG, unreadBy, WRONG_KIND } from './resume-words';

/* Setup's resume step: a file dropped or chosen, its lines on their way onto the person's own paper,
   then its words on it; what a file that couldn't be read is said with; and the basics typed there. */

let root: Root | undefined;

// Wide enough for the paper, which a narrow window leaves out.
beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(async () => {
  await page.viewport(414, 896);
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const SUMMARY: ResumeSummary = {
  fileName: 'ama-mensah.pdf',
  size: 30_000,
  readAt: 1,
  profileId: 'profile-1',
  counts: { roles: 2, degrees: 1, skills: 4 },
  unsure: [],
};

const AMA = Profile.parse({
  id: 'profile-1',
  createdAt: 0,
  updatedAt: 0,
  name: 'Ama Mensah',
  contact: { fullName: 'Ama Mensah', email: 'ama@example.com' },
  experience: [{ id: 'experience-1', company: 'Harbour Ferries', title: 'Second Mate' }],
});

const reading: ResumeState = { status: 'reading', fileName: SUMMARY.fileName };
const read = (counts = SUMMARY.counts): ResumeState => ({
  status: 'read',
  fileName: SUMMARY.fileName,
  summary: { ...SUMMARY, counts },
});

/** The step drawn in `state`, and what was pressed on it. */
function show(
  state: ResumeState,
  {
    own,
    onBasics,
    isVisit = false,
  }: { own?: Profile; onBasics?: () => Promise<void>; isVisit?: boolean } = {},
) {
  const did = {
    onFile: vi.fn<(file: File) => void>(),
    onContinue: vi.fn(),
    onSkip: vi.fn(),
    onBasics: vi.fn<(basics: Basics) => Promise<void>>(onBasics ?? (() => Promise.resolve())),
  };
  const host = document.body.appendChild(document.createElement('div'));
  const shown = (root = createRoot(host));
  const draw = (next: ResumeState, profile = own) => {
    flushSync(() => {
      const { onSkip, ...rest } = did;
      shown.render(
        createElement(ResumeStep, {
          ...{ bar: null, state: next, own: profile, ...rest },
          ...(isVisit ? {} : { onSkip }),
        }),
      );
    });
  };
  draw(state);
  return { ...did, draw };
}

const paper = () => {
  const found = document.querySelector<HTMLElement>(`.${paperStyles['paper'] ?? ''}`);
  if (found === null) throw new Error('no paper');
  return found;
};
/** The paper's lines still on their way. */
const coming = () => paper().querySelectorAll(`.${paperStyles['coming'] ?? ''}`).length;
const button = (name: string) => page.getByRole('button', { name, exact: true });
const title = (name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** A file dragged over the page, or over one thing on it, and what's done with it. */
function drag(
  type: 'dragenter' | 'dragleave' | 'drop',
  file?: File,
  over: EventTarget = document.body,
) {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file ?? new File(['x'], 'cv.pdf', { type: 'application/pdf' }));
  flushSync(() => {
    over.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
  });
}

describe('the resume step before a file', () => {
  it('asks for one on a blank paper, and says where it stays', async () => {
    const { onSkip } = show({ status: 'empty' });
    await expect.element(title('drop your resume.')).toBeVisible();
    await expect
      .element(page.getByText(/It’s read on this device, and stays here unless you connect an AI/u))
      .toBeVisible();
    expect(paper().textContent).toContain('Drop it here');
    // A picture of what's said beside it.
    expect(paper().getAttribute('aria-hidden')).toBe('true');
    // Paper is white in both themes.
    expect(paper().dataset['theme']).toBe('light');
    await userEvent.click(button('Go on without one'));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('on a visit from the dashboard has no way on without one, as the bar leads back', () => {
    show({ status: 'empty' }, { isVisit: true });
    expect(button('Go on without one').elements()).toEqual([]);
  });

  it('says to let go while one is over the page, and takes it', async () => {
    const { onFile } = show({ status: 'empty' });
    drag('dragenter');
    await expect.element(title('let go.')).toBeVisible();
    expect(paper().dataset['over']).toBe('');
    expect(paper().textContent).toContain('Let go');
    drag('dragleave');
    await expect.element(title('drop your resume.')).toBeVisible();
    drag('dragenter');
    drag('drop', new File(['x'], 'ama-mensah.pdf', { type: 'application/pdf' }));
    expect(onFile.mock.calls.map(([file]) => file.name)).toEqual(['ama-mensah.pdf']);
  });

  it('asks for one again once the file is taken off the page, though what it came in over has gone', async () => {
    show({ status: 'empty' });
    const choose = button('Choose a file').element();
    drag('dragenter', undefined, choose);
    await expect.element(title('let go.')).toBeVisible();
    // The button it came in over went with the page that asked: no leaving it is ever told.
    expect(choose.isConnected).toBe(false);
    const heading = title('let go.').element();
    drag('dragenter', undefined, heading);
    drag('dragenter', undefined, paper());
    drag('dragleave', undefined, heading);
    // From one thing to the next, it's still over the page.
    await expect.element(title('let go.')).toBeVisible();
    drag('dragleave', undefined, paper());
    await expect.element(title('drop your resume.')).toBeVisible();
  });
});

describe('the resume step as a file is read', () => {
  it('has its lines on their way, and lets them go on meanwhile', async () => {
    const { onContinue } = show(reading);
    await expect.element(title('got it.')).toBeVisible();
    await expect
      .element(
        page.getByRole('status').filter({ hasText: 'Reading ama-mensah.pdf on this device' }),
      )
      .toBeVisible();
    expect(coming()).toBeGreaterThan(5);
    await userEvent.click(button('Continue'));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it('puts what it says where its lines were, and counts it in the title', async () => {
    await withMotion();
    const { draw } = show(reading);
    draw(read(), AMA);
    await expect.element(title('2 roles, 1 degree, 4 skills.')).toBeVisible();
    await expect
      .element(page.getByText('Your resume is read: 2 roles, 1 degree, 4 skills.', { exact: true }))
      .toBeInTheDocument();
    const lines = [...paper().querySelectorAll<HTMLElement>('[data-lands]')];
    expect(lines.map(({ textContent }) => textContent)).toContain('Ama Mensah');
    // One after another from the top, the landing's own beat apart.
    expect(lines.map((line) => line.style.getPropertyValue('--n'))).toEqual(
      lines.map((_, index) => String(index)),
    );
    expect(ending(paper()).length).toBeGreaterThan(0);
    await motionEnds(paper());
    // The lines on their way have gone, and nothing's left going.
    for (const line of paper().querySelectorAll(`.${paperStyles['coming'] ?? ''}`))
      expect(getComputedStyle(line).clipPath).toBe('inset(0px 0px 0px 100%)');
  });

  it('marks what fillfree wasn’t sure of on the paper', () => {
    const summary = {
      ...SUMMARY,
      unsure: [{ field: 'contact.fullName', reason: 'Changed from all capitals' }],
    };
    show({ status: 'read', fileName: SUMMARY.fileName, summary }, { own: AMA });
    expect(paper().querySelector('mark')?.textContent).toBe('Ama Mensah');
  });

  it('marks it still where a file given since couldn’t be read, and never on another’s paper', () => {
    const unsure = [{ field: 'contact.fullName', reason: 'Changed from all capitals' }];
    const failed: ResumeState = { status: 'unread', fileName: 'cv.pdf', unread: TOO_BIG };
    const { draw } = show({ ...failed, summary: { ...SUMMARY, unsure } }, { own: AMA });
    expect(paper().querySelector('mark')?.textContent).toBe('Ama Mensah');
    draw({ ...failed, summary: { ...SUMMARY, unsure, profileId: 'profile-2' } });
    expect(paper().textContent).toContain('Ama Mensah');
    expect(paper().querySelector('mark')).toBeNull();
  });

  it('read before this visit, has its words there with nothing landing', () => {
    show(read(), { own: AMA });
    expect(paper().textContent).toContain('Ama Mensah');
    expect(paper().querySelectorAll('[data-lands]')).toHaveLength(0);
    expect(coming()).toBe(0);
  });

  it('says it’s read where nothing in it could be counted', async () => {
    show(read({ roles: 0, degrees: 0, skills: 0 }), { own: AMA });
    await expect.element(title('your resume is read.')).toBeVisible();
  });
});

describe('a resume that couldn’t be read', () => {
  const cases = [
    ['a scan', unreadBy(ERRORS.pdfNoText.code), 'no words in that one.'],
    ['a locked PDF', unreadBy(ERRORS.pdfLocked.code), 'that one’s locked.'],
    ['a damaged PDF', unreadBy(ERRORS.pdfUnopened.code), 'that one won’t open.'],
    ['a Word file with nothing in it', unreadBy(ERRORS.wordUnopened.code), 'that one won’t open.'],
    ['a damaged Word file', unreadBy(ERRORS.wordDamaged.code), 'that one won’t open.'],
    ['one too big', TOO_BIG, 'that one’s too big.'],
    ['another kind of file', WRONG_KIND, 'not a PDF or Word file.'],
    ['one that made no sense', unreadBy(ERRORS.resumeMadeNoSense.code), 'that one made no sense.'],
    ['any other failure', unreadBy(ERRORS.resumeUnread.code), 'couldn’t read that one.'],
  ] as const;
  it.each(cases)('says what’s wrong with %s, and the way on', async (_, unread, says) => {
    show({ status: 'unread', fileName: 'cv.pdf', unread });
    await expect.element(title(says)).toBeVisible();
    await expect.element(page.getByRole('alert')).toHaveTextContent(`${says} ${unread.lead}`);
    await expect.element(button('Choose another file')).toBeVisible();
    await expect.element(button('Type the basics')).toBeVisible();
    // The code, last and quiet; none for a file that's theirs to change.
    const code = page.getByText(new RegExp(unread.code ?? 'E\\d{3}', 'u')).elements();
    expect(code.length > 0).toBe(unread.code !== undefined);
    expect(paper().textContent).toContain('Drop it here');
  });

  it('lets them go on without it, but on a visit, whose bar leads back', async () => {
    const unread: ResumeState = { status: 'unread', fileName: 'cv.pdf', unread: TOO_BIG };
    const { onSkip } = show(unread);
    await button('Go on without it').click();
    expect(onSkip).toHaveBeenCalledTimes(1);
    root?.unmount();
    document.body.replaceChildren();
    show(unread, { isVisit: true });
    await expect.element(button('Choose another file')).toBeVisible();
    expect(button('Go on without it').elements()).toEqual([]);
  });

  it('leaves what was read before it on their paper, as it leaves it in their profile', () => {
    show({ status: 'unread', fileName: 'cv.pdf', unread: TOO_BIG }, { own: AMA });
    expect(paper().textContent).toContain('Ama Mensah');
    expect(paper().textContent).not.toContain('Drop it here');
  });
});

describe('the basics typed instead', () => {
  it('are kept as typed, and say under the press where they couldn’t be', async () => {
    let holds = false;
    const { onBasics } = show(
      { status: 'empty' },
      {
        onBasics: () =>
          holds ? Promise.resolve() : Promise.reject(new DOMException('no', 'QuotaExceededError')),
      },
    );
    await userEvent.click(button('Type the basics'));
    await expect.element(title('type the basics.')).toBeVisible();
    await userEvent.fill(page.getByLabelText('Your name'), 'Ama Mensah');
    await userEvent.fill(page.getByLabelText('Job title'), 'Second Mate');
    const keep = button('That’s me');
    await userEvent.click(keep);
    await expect.element(page.getByRole('alert')).toBeVisible();
    await expect.element(page.getByLabelText('Your name')).toHaveValue('Ama Mensah');
    holds = true;
    await userEvent.click(keep);
    await expect.poll(() => onBasics.mock.calls.length).toBe(2);
    expect(onBasics.mock.calls[1]?.[0]).toMatchObject({
      name: 'Ama Mensah',
      title: 'Second Mate',
    });
  });

  it('stay as typed while a file is carried over the page and off it', async () => {
    const { onFile } = show({ status: 'empty' });
    await userEvent.click(button('Type the basics'));
    await userEvent.fill(page.getByLabelText('Your name'), 'Ama Mensah');
    drag('dragenter');
    await expect.element(title('let go.')).toBeVisible();
    drag('dragleave');
    await expect.element(title('type the basics.')).toBeVisible();
    await expect.element(page.getByLabelText('Your name')).toHaveValue('Ama Mensah');
    // Let go of, it's what they give instead.
    drag('dragenter');
    drag('drop');
    expect(onFile).toHaveBeenCalledOnce();
    await expect.element(title('drop your resume.')).toBeVisible();
  });

  it('lead back to a file', async () => {
    show({ status: 'empty' });
    await userEvent.click(button('Type the basics'));
    await userEvent.click(button('Use a file instead'));
    await expect.element(title('drop your resume.')).toBeVisible();
  });
});
