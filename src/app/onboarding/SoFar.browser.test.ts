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

function show({
  step,
  resume = READ,
  ai,
  answers = 0,
  done = [],
  fresh,
}: {
  step: SoFarStep;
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
      ['AI', 'Not yet'],
      ['Profile', 'Not yet'],
      ['Answers', 'Not yet'],
      ['Toolbar', 'Not yet'],
    ]);
    expect(host.querySelector('[data-current] dt')?.textContent).toBe('AI');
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
      ['Toolbar', 'Not yet'],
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
    ]);
  });

  it('keeps the answers row’s bar on its own step until it’s finished, whatever was saved before', () => {
    const before = show({ step: 'answers', answers: 3, done: ['ai', 'profile'] });
    expect(rowsOf(before)[3]).toEqual(['Answers', 'Not yet']);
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
