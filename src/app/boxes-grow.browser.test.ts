import { createElement, useState, type SubmitEvent } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent, type Locator } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { Button } from '../ui/components/Button';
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

describe('a line of their own words', () => {
  const height = (box: Locator) => Math.round(box.element().getBoundingClientRect().height);

  it('is an input’s height until it wraps, then as tall as its words, back to one line without them', async () => {
    show(
      createElement(
        'div',
        {},
        createElement(Field, { label: 'A step', grows: true }),
        createElement(Field, { label: 'A name' }),
      ),
    );
    const step = page.getByLabelText('A step');
    expect(height(step)).toBe(height(page.getByLabelText('A name')));
    await userEvent.fill(step, 'Call the office');
    expect(height(step)).toBe(height(page.getByLabelText('A name')));

    await userEvent.fill(step, LONG);
    await showsAll(step, LONG);
    expect(height(step)).toBeGreaterThan(2 * height(page.getByLabelText('A name')));

    await userEvent.fill(step, '');
    expect(height(step)).toBe(height(page.getByLabelText('A name')));
  });

  it('opens as tall as the words it’s given to change', async () => {
    show(createElement(Field, { label: 'A step', grows: true, defaultValue: LONG }));
    await showsAll(page.getByLabelText('A step'), LONG);
  });

  it('keeps the buttons beside it level with its first line', async () => {
    show(
      createElement(Field, {
        label: 'A step',
        grows: true,
        action: [
          createElement(Button, { key: 'save', variant: 'secondary', children: 'Save' }),
          createElement(Button, { key: 'cancel', variant: 'link', children: 'Cancel' }),
        ],
      }),
    );
    const step = page.getByLabelText('A step');
    const middles = () =>
      ['Save', 'Cancel'].map((name) => {
        const { top, height } = page
          .getByRole('button', { name })
          .element()
          .getBoundingClientRect();
        return Math.round(top + height / 2 - step.element().getBoundingClientRect().top);
      });
    expect(middles()).toEqual([22, 22]);
    await userEvent.fill(step, LONG);
    await showsAll(step, LONG);
    expect(middles()).toEqual([22, 22]);
  });

  it('stays one line of text: Enter sends its form, and a break pasted in is a space', async () => {
    const sent: string[] = [];
    function Form() {
      const [words, setWords] = useState('Call the office');
      return createElement(
        'form',
        {
          onSubmit: (event: SubmitEvent) => {
            event.preventDefault();
            sent.push(words);
          },
        },
        createElement(Field, { label: 'A step', grows: true, value: words, onChange: setWords }),
      );
    }
    show(createElement(Form));
    const step = page.getByLabelText('A step');
    await userEvent.click(step);
    await userEvent.keyboard('{End}{Enter}');
    expect(sent).toEqual(['Call the office']);
    await expect.element(step).toHaveValue('Call the office');

    // Pasted in the middle, the caret stays after it.
    const box = step.element() as HTMLTextAreaElement;
    box.setRangeText(' Ama\nor Kofi at', 4, 4, 'end');
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    await expect.element(step).toHaveValue('Call Ama or Kofi at the office');
    expect(box.selectionStart).toBe('Call Ama or Kofi at'.length);
  });

  it('sends by the form’s own button, so Enter again while it’s saving sends nothing', async () => {
    const sent: string[] = [];
    function Form() {
      const [saving, setSaving] = useState(false);
      return createElement(
        'form',
        {
          onSubmit: (event: SubmitEvent) => {
            event.preventDefault();
            sent.push('once');
            setSaving(true);
          },
        },
        createElement(Field, { label: 'A name', grows: true }),
        // The first button isn't the form's: Enter goes past it.
        createElement(Button, { variant: 'secondary', children: 'Add' }),
        createElement(Button, {
          variant: 'primary',
          type: 'submit',
          isDisabled: saving,
          children: 'Save',
        }),
      );
    }
    show(createElement(Form));
    const name = page.getByLabelText('A name');
    await userEvent.click(name);
    await userEvent.keyboard('The night move{Enter}');
    expect(sent).toEqual(['once']);
    await expect.element(page.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect.element(name).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(sent).toEqual(['once']);
    await expect.element(name).toHaveValue('The night move');
  });

  it('leaves Enter to who handles it, and sends nothing then', async () => {
    let sent = 0;
    let added = 0;
    show(
      createElement(
        'form',
        {
          onSubmit: (event: SubmitEvent) => {
            event.preventDefault();
            sent += 1;
          },
        },
        createElement(Field, {
          label: 'Add a fact',
          grows: true,
          onKeyDown: (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            added += 1;
          },
        }),
      ),
    );
    const fact = page.getByLabelText('Add a fact');
    await userEvent.click(fact);
    await userEvent.keyboard('Four crews{Enter}');
    expect([added, sent]).toEqual([1, 0]);
    await expect.element(fact).toHaveValue('Four crews');
  });

  it('shows all of it on the why cards and a story’s part', async () => {
    const why = 'In your own words (optional)';
    show(
      createElement(TapCard, {
        kind: 'why',
        question: 'What draws you to working on the water?',
        asks: whyAsks().asks,
        write: (tapped, line) => whyDraft(tapped, line, []),
        hooks: [],
        onUse: () => undefined,
        onType: () => undefined,
      }),
    );
    await userEvent.fill(page.getByLabelText(why), LONG);
    await showsAll(page.getByLabelText(why), LONG);
    root?.unmount();
    document.body.replaceChildren();

    show(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        takeFocus: false,
        write: () => Promise.resolve({ words: LONG, by: 'ai' as const }),
        onUse: () => undefined,
      }),
    );
    await userEvent.fill(page.getByLabelText(why), LONG);
    await showsAll(page.getByLabelText(why), LONG);
    root?.unmount();
    document.body.replaceChildren();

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
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'We were short on the rota in the busy season.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await userEvent.fill(page.getByLabelText('What was your part?'), LONG);
    await showsAll(page.getByLabelText('What was your part?'), LONG);
  });
});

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
        write: () => Promise.resolve({ words: LONG, by: 'ai' as const }),
        onUse: () => undefined,
      }),
    );
    await userEvent.click(page.getByRole('button', { name: 'Remote work' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await showsAll(page.getByLabelText('The answer'), LONG);
  });
});
