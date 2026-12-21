import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { ResumeState } from './ResumeStep';
import { SoFar, type SoFarStep } from './SoFar';

/* What setup has given fillfree so far, a row each: what's there, "Not now" for a step passed over,
   a bar for one to come, and the highlighter behind the words of the step finished on this visit. */

let root: Root | undefined;

// Wide enough for the form to be drawn: narrower, it's heard and not seen.
beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(async () => {
  await page.viewport(414, 896);
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const READ: ResumeState = {
  status: 'read',
  file: { name: 'ama-mensah.pdf', size: 30_000 },
  summary: {
    fileName: 'ama-mensah.pdf',
    size: 30_000,
    readAt: 1,
    profileId: 'p1',
    counts: { roles: 2, degrees: 1, skills: 4 },
    unsure: [],
  },
};

const FAILED: ResumeState = {
  status: 'error',
  file: { name: 'resume.pdf', size: 4_000 },
  message: 'It couldn’t be read.',
};

function show({
  step,
  resume = READ,
  ai,
  answers = 0,
  done = [],
  fresh,
}: {
  step: SoFarStep | 'set' | 'welcome';
  resume?: ResumeState;
  ai?: string;
  answers?: number;
  done?: string[];
  fresh?: SoFarStep;
}) {
  const host = document.createElement('main');
  host.style.width = '280px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SoFar, { step, resume, ai, answers, done, fresh }));
  });
  return host;
}

/** Each row as [label, its words], the words as heard, their no-break spaces as spaces. */
const rowsOf = (host: HTMLElement) =>
  [...host.querySelectorAll('dt')].map((label) => [
    label.textContent,
    label.nextElementSibling?.textContent.replace(/\s+/g, ' '),
  ]);

describe('what setup has so far', () => {
  it('on the AI step, has the resume read and every other step to come', () => {
    const host = show({ step: 'ai' });
    expect(rowsOf(host)).toEqual([
      ['Resume', '2 roles · 1 degree · 4 skills'],
      ['AI', 'To pick'],
      ['Profile', 'To check'],
      ['Answers', 'To answer'],
      ['Toolbar', 'To pin'],
      ['Practice', 'To try'],
    ]);
    expect(host.querySelector('[data-current] dt')?.textContent).toBe('AI');
  });

  it('marks each row in the panel’s code, with no title or count of its own beside the steps', () => {
    const host = show({ step: 'profile', ai: 'Free AI with OpenRouter', done: ['ai'] });
    const states = [...host.querySelectorAll('dt [data-state]')].map((marker) =>
      marker.getAttribute('data-state'),
    );
    expect(states).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']);
    const [resume, , profile, answers] = [...host.querySelectorAll<HTMLElement>('dt [data-state]')];
    if (resume === undefined || profile === undefined || answers === undefined) {
      throw new Error('no markers');
    }
    // Done, the done colour with its check; the step on screen, the highlighter; to come, a ring
    // as thick as the panel's track.
    expect(getComputedStyle(resume).backgroundColor).toBe('rgb(43, 59, 255)');
    expect(resume.querySelector('svg path')).not.toBeNull();
    expect(getComputedStyle(profile).backgroundColor).toBe('rgb(255, 228, 92)');
    expect(getComputedStyle(answers).borderTopWidth).toBe('3px');
    expect(getComputedStyle(answers).borderTopColor).toBe('rgb(201, 204, 220)');
    // The bar's "Step 3 of 6" is the one count on screen; heard, the region is still "So far".
    expect(host.querySelector('p:not([role="status"])')).toBeNull();
    expect(host.textContent).not.toMatch(/So far|of 6/);
    expect(page.getByRole('region', { name: 'So far', exact: true }).elements()).toHaveLength(1);
  });

  it('says what each finished step gave, and "Not now" for the ones passed over', () => {
    const host = show({
      step: 'pin',
      resume: { status: 'empty' },
      answers: 10,
      done: ['ai', 'profile', 'answers'],
    });
    expect(rowsOf(host)).toEqual([
      ['Resume', 'Not now'],
      ['AI', 'Not now'],
      ['Profile', 'Checked'],
      ['Answers', '10 saved'],
      ['Toolbar', 'To pin'],
      ['Practice', 'To try'],
    ]);
  });

  it('says "Not now" for answers passed over, and the AI by its name once there is one', () => {
    const host = show({
      step: 'pin',
      ai: 'Free AI with OpenRouter',
      done: ['ai', 'profile', 'answers', 'pin'],
    });
    expect(rowsOf(host).slice(1)).toEqual([
      ['AI', 'Free AI with OpenRouter'],
      ['Profile', 'Checked'],
      ['Answers', 'Not now'],
      ['Toolbar', 'Pinned'],
      ['Practice', 'To try'],
    ]);
  });

  it('keeps the answers row to come on its own step until it’s finished, whatever was saved before', () => {
    const before = show({ step: 'answers', answers: 3, done: ['ai', 'profile'] });
    expect(rowsOf(before)[3]).toEqual(['Answers', 'To answer']);
    root?.unmount();
    document.body.replaceChildren();
    const after = show({ step: 'answers', answers: 13, done: ['ai', 'profile', 'answers'] });
    expect(rowsOf(after)[3]).toEqual(['Answers', '13 saved']);
  });

  it('sweeps the highlighter in behind the words of the step finished on this visit only', () => {
    const host = show({ step: 'ai', ai: 'Free AI with OpenRouter', fresh: 'ai' });
    const swept = host.querySelectorAll('[data-sweep]');
    expect(swept).toHaveLength(1);
    expect(swept[0]?.closest('dd')?.previousElementSibling?.textContent).toBe('AI');
  });

  it('on step 1, says the resume is to add before a file, and counts it once it’s read', () => {
    const before = show({ step: 'resume', resume: { status: 'empty' } });
    expect(rowsOf(before)).toEqual([
      ['Resume', 'To add'],
      ['AI', 'To pick'],
      ['Profile', 'To check'],
      ['Answers', 'To answer'],
      ['Toolbar', 'To pin'],
      ['Practice', 'To try'],
    ]);
    expect(before.querySelector('[data-current] dt')?.textContent).toBe('Resume');
    expect(before.querySelector('dt [data-state="done"]')).toBeNull();
    root?.unmount();
    document.body.replaceChildren();
    const after = show({ step: 'resume' });
    expect(rowsOf(after)[0]).toEqual(['Resume', '2 roles · 1 degree · 4 skills']);
    expect(after.querySelector('dt [data-state]')?.getAttribute('data-state')).toBe('done');
  });

  it('on step 1, says a read failed with no way back and nothing aloud: the step’s box has both', () => {
    const onIt = show({ step: 'resume', resume: FAILED });
    expect(rowsOf(onIt)[0]).toEqual(['Resume', 'Couldn’t read it']);
    expect(onIt.querySelector('a')).toBeNull();
    expect(onIt.querySelector('[role="status"]')).toBeNull();
    root?.unmount();
    document.body.replaceChildren();
    // From a later step, the way back to step 1, and the failure said aloud.
    const later = show({ step: 'ai', resume: FAILED });
    expect(rowsOf(later)[0]).toEqual(['Resume', 'Couldn’t read it · Try another']);
    expect(later.querySelector('[role="status"]')?.textContent).toBe('Couldn’t read your resume');
  });

  it('in a narrow window, shows a failed read from a later step, not on step 1, where the box says it', async () => {
    await page.viewport(900, 800);
    const onIt = show({ step: 'resume', resume: FAILED });
    expect(onIt.querySelector('section')?.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    root?.unmount();
    document.body.replaceChildren();
    const later = show({ step: 'ai', resume: FAILED });
    expect(later.querySelector('dd')?.getBoundingClientRect().width).toBeGreaterThan(100);
  });

  it('on “you’re set”, is the record whole: nothing to come, each row done swept in after the one above', () => {
    const host = show({
      step: 'set',
      ai: 'Free AI with OpenRouter',
      answers: 14,
      done: ['ai', 'profile', 'answers', 'practice'],
    });
    expect(host.querySelector('p')?.textContent).toBe('Your setup5 of 6');
    expect(page.getByRole('region', { name: 'Your setup', exact: true }).elements()).toHaveLength(
      1,
    );
    expect(rowsOf(host)).toEqual([
      ['Resume', '2 roles · 1 degree · 4 skills'],
      ['AI', 'Free AI with OpenRouter'],
      ['Profile', 'Checked'],
      ['Answers', '14 saved'],
      ['Toolbar', 'Not now'],
      ['Practice', 'Tried'],
    ]);
    // No row is the step on screen, and nothing is said aloud: nothing changes here.
    expect(host.querySelector('[data-current]')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();
    // Each done row's words and disc come in at its own stagger, one row after another.
    const swept = [...host.querySelectorAll('[data-sweep]')].map((word) =>
      word.getAttribute('data-at'),
    );
    expect(swept).toEqual(['5', '6', '7', '8', '10']);
    const popped = [...host.querySelectorAll('dt [data-state="done"]')].map((disc) =>
      disc.getAttribute('data-at'),
    );
    expect(popped).toEqual(['5', '6', '7', '8', '10']);
    // The disc of a row done in yellow, as the panel's cobalt barely shows on the ink.
    const disc = host.querySelector('dt [data-state="done"]');
    expect(disc === null ? '' : getComputedStyle(disc).backgroundColor).toBe('rgb(255, 228, 92)');
  });

  it('on “you’re set”, says "Not now" for a resume never read and a practice run skipped', () => {
    const host = show({ step: 'set', resume: { status: 'empty' }, done: [] });
    expect(rowsOf(host)[0]).toEqual(['Resume', 'Not now']);
    expect(rowsOf(host)[5]).toEqual(['Practice', 'Not now']);
    expect(host.querySelector('p')?.textContent).toBe('Your setup0 of 6');
  });

  it('on “you’re set”, says a resume couldn’t be read, with no way back: the screen ends setup', () => {
    const host = show({
      step: 'set',
      resume: { status: 'error', file: { name: 'resume.pdf', size: 4009 }, message: 'Broken.' },
      done: [],
    });
    expect(rowsOf(host)[0]).toEqual(['Resume', 'Couldn’t read it']);
    expect(host.querySelector('a')).toBeNull();
    expect(host.querySelector('[data-state="done"]')).toBeNull();
  });

  it('on “you’re set”, runs over a resume’s bar while it’s still read, as So far does', () => {
    const host = show({
      step: 'set',
      resume: { status: 'reading', file: { name: 'resume.pdf', size: 4009 } },
      done: [],
    });
    expect(rowsOf(host)[0]).toEqual(['Resume', 'Reading']);
    expect(host.querySelector('dd [aria-hidden="true"]')).not.toBeNull();
  });

  it('on the welcome, is what setup will give: every row to come in the ink’s muted white, no count', () => {
    const host = show({ step: 'welcome', resume: { status: 'empty' }, done: [] });
    // Nothing's done the first time, so it's named and not counted.
    expect(host.querySelector('p')?.textContent).toBe('Your setup');
    expect(page.getByRole('region', { name: 'Your setup', exact: true }).elements()).toHaveLength(
      1,
    );
    expect(rowsOf(host)).toEqual([
      ['Resume', 'To add'],
      ['AI', 'To pick'],
      ['Profile', 'To check'],
      ['Answers', 'To answer'],
      ['Toolbar', 'To pin'],
      ['Practice', 'To try'],
    ]);
    // Every ring empty, none the step on screen, and nothing said aloud: nothing changes here.
    const states = [...host.querySelectorAll('dt [data-state]')].map((marker) =>
      marker.getAttribute('data-state'),
    );
    expect(states).toEqual(Array<string>(6).fill('upcoming'));
    expect(host.querySelector('[data-current]')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();
    // What's to come in the ink's muted white, as a label is: the card is drawn on the ink.
    const toCome = host.querySelector('dd span');
    expect(toCome === null ? '' : getComputedStyle(toCome).color).toBe('rgb(163, 167, 199)');
  });

  it('on the welcome after a step, has that row as it is, with nothing swept in', () => {
    const host = show({ step: 'welcome', resume: READ, ai: 'Free AI with OpenRouter', done: [] });
    expect(rowsOf(host)).toEqual([
      ['Resume', '2 roles · 1 degree · 4 skills'],
      ['AI', 'Free AI with OpenRouter'],
      ['Profile', 'To check'],
      ['Answers', 'To answer'],
      ['Toolbar', 'To pin'],
      ['Practice', 'To try'],
    ]);
    expect(host.querySelector('[data-sweep]')).toBeNull();
    expect(host.querySelector('dt [data-state="done"][data-at]')).toBeNull();
    expect(host.querySelector('p')?.textContent).toBe('Your setup');
  });

  it('on the welcome, has a resume read on a later step as it is, not sweeping or counting up', () => {
    const host = show({ step: 'welcome', resume: { ...READ, fresh: true }, done: [] });
    // Its counts whole at once: counting up, they'd start at 1 role, 1 degree and 1 skill.
    expect(rowsOf(host)[0]).toEqual(['Resume', '2 roles · 1 degree · 4 skills']);
    expect(host.querySelector('[data-sweep]')).toBeNull();
  });

  it('on the welcome, says a read that failed in the muted white, with no way back but its own', () => {
    const host = show({ step: 'welcome', resume: FAILED, done: [] });
    expect(rowsOf(host)[0]).toEqual(['Resume', 'Couldn’t read it']);
    const failed = host.querySelector('dd span');
    expect(failed === null ? '' : getComputedStyle(failed).color).toBe('rgb(163, 167, 199)');
    expect(host.querySelector('a')).toBeNull();
  });

  it('ends a long name in an ellipsis, so the form keeps its width', () => {
    const host = show({
      step: 'profile',
      ai: 'A model on this computer, at its own address on the local network',
      done: ['ai'],
    });
    const words = [...host.querySelectorAll('dd')][1];
    expect(words?.scrollWidth).toBeGreaterThan(words?.clientWidth ?? 0);
    expect(host.scrollWidth).toBe(280);
  });
});
