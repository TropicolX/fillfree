import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SectionIndex } from './SectionIndex';

/* Settings' "On this page" on its own, over a column of sections as Settings has, each taller
   than the window. */

interface Shown {
  readonly id: string;
  readonly name: string;
  /** Whether its heading takes the keyboard already, as a section brought into view does. */
  readonly focusable?: boolean;
}

const AI: Shown = { id: 'ai', name: 'Your AI', focusable: true };
const USAGE: Shown = { id: 'usage', name: 'Usage' };
const NOT_ASKED: Shown = { id: 'not-asked', name: 'Questions fillfree leaves to you' };
const APPEARANCE: Shown = { id: 'appearance', name: 'Appearance' };

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A section as Settings has them: its heading first, named for it. */
function sectionOf({ id, name, focusable = false }: Shown) {
  const section = document.createElement('section');
  section.setAttribute('aria-labelledby', id);
  section.style.minHeight = '1200px';
  const heading = document.createElement('h2');
  heading.id = id;
  heading.textContent = name;
  if (focusable) heading.tabIndex = -1;
  section.append(heading);
  return section;
}

/** The index over a column of these sections, which is returned to change as Settings' do. */
function show(first: readonly Shown[]) {
  const host = document.createElement('div');
  const sections = document.createElement('div');
  sections.append(...first.map(sectionOf));
  document.body.append(host, sections);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SectionIndex, { of: { current: sections } }));
  });
  return sections;
}

const index = () => page.getByRole('navigation', { name: 'On this page' });
const named = () =>
  index()
    .getByRole('button')
    .elements()
    .map(({ textContent }) => textContent);

describe('“On this page”', () => {
  it('names each section by its heading, in their order, as they show and go', async () => {
    const sections = show([AI, USAGE, APPEARANCE]);
    await expect.element(index().getByRole('button', { name: 'Appearance' })).toBeVisible();
    expect(named()).toEqual(['Your AI', 'Usage', 'Appearance']);

    // One that shows once what's in it is read, and one that goes.
    sections.insertBefore(sectionOf(NOT_ASKED), sections.lastElementChild);
    await expect
      .poll(named)
      .toEqual(['Your AI', 'Usage', 'Questions fillfree leaves to you', 'Appearance']);
    sections.children[1]?.remove();
    await expect.poll(named).toEqual(['Your AI', 'Questions fillfree leaves to you', 'Appearance']);
  });

  it('brings a section to the top as its name is pressed, the keyboard on its heading', async () => {
    show([AI, USAGE, APPEARANCE]);
    const heading = (name: string) => page.getByRole('heading', { name, level: 2 });

    await userEvent.click(index().getByRole('button', { name: 'Appearance' }));
    await expect.element(heading('Appearance')).toHaveFocus();
    expect(heading('Appearance').element().getBoundingClientRect().top).toBeCloseTo(0, 0);
    expect(heading('Appearance').element().getAttribute('tabindex')).toBe('-1');

    await userEvent.click(index().getByRole('button', { name: 'Your AI' }));
    await expect.element(heading('Your AI')).toHaveFocus();
    expect(heading('Your AI').element().getBoundingClientRect().top).toBeCloseTo(0, 0);
  });
});
