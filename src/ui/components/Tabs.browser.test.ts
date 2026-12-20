import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Segmented } from './Tabs';

/*
 * A segmented control as a person uses it, where a row may have nothing lit yet and pressing the
 * lit pill means something (DESIGN 7, Settings' "How fillfree writes as you").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const SENTENCES = [
  { id: 'short', title: 'Short' },
  { id: 'medium', title: 'Medium' },
  { id: 'long', title: 'Long' },
];

/** The control, with what it was told: each change, and each press on the lit pill. */
function show(value: string | undefined, more: { describedBy?: string; line?: string } = {}) {
  const changes: string[] = [];
  const presses: string[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        Fragment,
        null,
        createElement(Segmented, {
          label: 'Sentences',
          options: SENTENCES,
          value,
          onChange: (id: string) => changes.push(id),
          onPressLit: () => presses.push(value ?? ''),
          ...(more.describedBy === undefined ? {} : { describedBy: more.describedBy }),
        }),
        more.line === undefined ? null : createElement('p', { id: more.describedBy }, more.line),
      ),
    );
  });
  return { changes, presses };
}

const pill = (name: string) => page.getByRole('radio', { name });
/** A pill as a pointer presses it: its visible words, as the radio itself is hidden. */
const words = (name: string) => page.getByText(name, { exact: true });

describe('a segmented control', () => {
  it('lights nothing where nothing is chosen, and Tab lands on the first pill without choosing it', async () => {
    const { changes } = show(undefined);

    for (const { title } of SENTENCES) await expect.element(pill(title)).not.toBeChecked();
    await userEvent.tab();
    await expect.element(pill('Short')).toHaveFocus();
    expect(changes).toEqual([]);

    // An arrow key chooses, as it does where one is lit.
    await userEvent.keyboard('{ArrowRight}');
    expect(changes).toEqual(['medium']);
  });

  it('hears a press on the lit pill once, by pointer, by Space and by a screen reader, which isn’t a change', async () => {
    const { changes, presses } = show('short');
    await expect.element(pill('Short')).toBeChecked();

    await words('Short').click();
    expect(presses).toEqual(['short']);
    // Firefox clicks the radio too as Space comes up: still one press.
    await userEvent.keyboard(' ');
    expect(presses).toEqual(['short', 'short']);
    // A click with no pointer or key behind it, as a screen reader's, is a press of its own.
    await new Promise((done) => setTimeout(done, 0));
    (pill('Short').element() as HTMLElement).click();
    expect(presses).toEqual(['short', 'short', 'short']);
    expect(changes).toEqual([]);

    // A press on another pill is a change, and not a press on the lit one.
    await words('Long').click();
    expect(changes).toEqual(['long']);
    expect(presses).toEqual(['short', 'short', 'short']);
  });

  it('fills the chosen pill with the colour of what’s pressed and picked, in both themes', async () => {
    show('medium');
    const chosen = words('Medium').element().closest('label');
    if (chosen === null) throw new Error('The pill has no label.');
    // The tokens as the browser gives them, in the theme shown.
    const probe = document.createElement('div');
    probe.style.background = 'var(--primary)';
    probe.style.color = 'var(--on-primary)';
    document.body.append(probe);
    try {
      for (const theme of ['light', 'dark']) {
        document.documentElement.dataset['theme'] = theme;
        const { backgroundColor: fill, color: ink } = getComputedStyle(probe);
        // Its fill comes in over the quick duration.
        await expect.poll(() => getComputedStyle(chosen).backgroundColor).toBe(fill);
        expect(getComputedStyle(chosen).color, theme).toBe(ink);
      }
    } finally {
      delete document.documentElement.dataset['theme'];
    }
  });

  it('is described by the line it’s given', async () => {
    show('short', { describedBy: 'sentences-line', line: 'Your choice.' });

    await expect
      .element(page.getByRole('radiogroup', { name: 'Sentences' }))
      .toHaveAccessibleDescription('Your choice.');
  });
});
