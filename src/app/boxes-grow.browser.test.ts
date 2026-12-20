import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent, type Locator } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { Field } from '../ui/components/Field';
import { WhyCard } from './onboarding/WhyCard';
import { wheresFrom } from './panel/story';
import { StoryCard } from './panel/StoryCard';
import { TapCard } from './panel/TapCard';
import { whyAsks, whyDraft } from './panel/why-here';
import { FromWriting } from './stories/FromWriting';
import { TellingSteps } from './stories/TellingSteps';

/*
 * Every box that holds a long answer, a draft or a story is as tall as what's in it, at the side
 * panel's narrowest, so all of it is read before it's used.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  for (const face of faces.splice(0)) document.fonts.delete(face);
});

/** Fonts a test loaded, taken out after it. */
const faces: FontFace[] = [];

/** fillfree's text face, its letters half as big again, so the words in it wrap to more lines. */
const WIDE = new URL(
  '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  import.meta.url,
).href;

const LONG =
  'When two of the crew left in the same month, the night crossings were left short, so I asked ' +
  'the skipper whether I could redo the rota myself. I swapped the shifts round so that nobody ' +
  'worked two nights in a row, and every crossing that month sailed on time. The crew kept the ' +
  'rota after I moved on, and the skipper asked me to train the next mate on it.';

function show(element: Parameters<Root['render']>[0]) {
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(element);
  });
}

/** All of what's in the box shows: nothing is scrolled out of it. */
async function showsAll(box: Locator, words: string) {
  await expect.element(box).toHaveValue(words);
  const drawn = box.element();
  expect(drawn.scrollHeight).toBeLessThanOrEqual(drawn.clientHeight);
}

function Controlled({ start }: { start: string }) {
  const [words, setWords] = useState(start);
  return createElement(Field, {
    label: 'The answer',
    multiline: true,
    value: words,
    onChange: setWords,
  });
}

describe('a box with a long answer in it', () => {
  it('shows all of it in a text field, set from outside or typed, up to most of the window', async () => {
    show(createElement(Controlled, { start: LONG }));
    const box = page.getByLabelText('The answer');
    await showsAll(box, LONG);
    await userEvent.fill(box, `${LONG} And again.`);
    await showsAll(box, `${LONG} And again.`);
    root?.unmount();
    document.body.replaceChildren();

    show(createElement(Field, { label: 'Typed', multiline: true }));
    await userEvent.fill(page.getByLabelText('Typed'), LONG);
    await showsAll(page.getByLabelText('Typed'), LONG);
    root?.unmount();
    document.body.replaceChildren();

    const longest = Array.from({ length: 8 }, () => LONG).join(' ');
    show(createElement(Controlled, { start: longest }));
    const capped = page.getByLabelText('The answer');
    await expect.element(capped).toHaveValue(longest);
    const drawn = capped.element();
    expect(drawn.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight * 0.6 + 1);
    expect(drawn.scrollHeight).toBeGreaterThan(drawn.clientHeight);
  });

  it('fits its words again as the font they’re in loads', async () => {
    show(createElement(Controlled, { start: LONG }));
    const box = page.getByLabelText('The answer');
    await showsAll(box, LONG);
    const before = box.element().clientHeight;

    // size-adjust is in both browsers the tests run in, but not yet in TypeScript's DOM types.
    const bigger: FontFaceDescriptors & { sizeAdjust: string } = { sizeAdjust: '150%' };
    const face = new FontFace('fillfree text', `url(${WIDE})`, bigger);
    faces.push(face);
    document.fonts.add(face);
    await face.load();
    await expect.poll(() => box.element().clientHeight).toBeGreaterThan(before);
    await showsAll(box, LONG);
  });

  it('shows all of a long line typed on a tap card, and again as they come back to it', async () => {
    show(
      createElement(TapCard, {
        kind: 'why',
        question: 'What draws you to working on the water?',
        asks: whyAsks().asks,
        write: (tapped, line) => whyDraft(tapped, line, []),
        hooks: [],
        longLine: true,
        onUse: () => undefined,
        onType: () => undefined,
      }),
    );
    const line = page.getByLabelText('In your own words (optional)');
    await userEvent.fill(line, LONG);
    await showsAll(line, LONG);

    // The box goes as the draft shows, and is a new one, the same line in it, back from the draft.
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await userEvent.click(page.getByRole('button', { name: 'Change my taps' }));
    await showsAll(page.getByLabelText('In your own words (optional)'), LONG);
  });

  it('shows all of a story told on the panel’s story card', async () => {
    show(
      createElement(StoryCard, {
        question: 'Tell us about a time you disagreed with a teammate.',
        sparks: ['A plan you pushed back on'],
        wheres: wheresFrom(undefined),
        onKeep: () => undefined,
        onClose: () => undefined,
      }),
    );
    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await userEvent.click(page.getByRole('button', { name: /Volunteering/ }));
    const told = page.getByLabelText('Tell me what happened, like you’d tell a friend.');
    await userEvent.fill(told, LONG);
    await showsAll(told, LONG);
  });

  it('shows all of a passage a story starts from, and all of what’s pasted', async () => {
    show(
      createElement(TellingSteps, {
        title: 'From a letter or review',
        counted: 'Story',
        prompt: 'What happened?',
        hint: 'Change anything.',
        example: '',
        steps: [
          {
            ask: 'The rota',
            under: '',
            words: LONG,
            keeps: () => {
              throw new Error('Nothing is kept here.');
            },
          },
        ],
        hear: () => Promise.resolve([]),
        keep: () => Promise.resolve(),
        onDone: () => undefined,
      }),
    );
    await showsAll(page.getByLabelText('What happened?'), LONG);

    // Nothing heard in it: the check hands it back, a new box with the same words, to change.
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await expect.element(page.getByRole('alert')).toBeVisible();
    await showsAll(page.getByLabelText('What happened?'), LONG);
    root?.unmount();
    document.body.replaceChildren();

    show(
      createElement(FromWriting, {
        find: () => Promise.resolve([]),
        hear: () => Promise.resolve([]),
        keep: () => Promise.resolve(),
        onDone: () => undefined,
      }),
    );
    const letter = `Dear crewing team,\n\n${LONG}\n\nWarm wishes`;
    await userEvent.fill(page.getByRole('textbox', { name: 'Paste it here' }), letter);
    await showsAll(page.getByRole('textbox', { name: 'Paste it here' }), letter);
  });

  it('shows all of a draft their AI wrote on onboarding’s why card', async () => {
    show(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        takeFocus: false,
        write: () => Promise.resolve({ words: LONG, byAi: true }),
        onUse: () => undefined,
      }),
    );
    await userEvent.click(page.getByRole('button', { name: 'Remote work' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await showsAll(page.getByLabelText('The answer'), LONG);
  });
});
