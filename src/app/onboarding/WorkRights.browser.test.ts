import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { contrast } from '../../ui/browser-test-contrast';
import type { WorkRow } from './work-rights';
import { WorkRights } from './WorkRights';

/*
 * "Where can you already work?" on its own, as a person uses it: by press, by keys, by typing. The
 * design tokens are loaded as on every page, so it has its real sizes.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** The card, starting from `start`, with what it was asked to save or leave. */
function show(start: readonly WorkRow[]) {
  const onSave = vi.fn();
  const onLater = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(createElement(WorkRights, { start, question: undefined, onSave, onLater }));
  return { onSave, onLater };
}

const row = (country: string) => page.getByRole('radiogroup', { name: country });
const answer = (country: string, words: string) => row(country).getByRole('radio', { name: words });
const box = () => page.getByRole('combobox', { name: 'Add a country' });
const save = () => userEvent.click(page.getByRole('button', { name: 'Save' }));

/**
 * Types into the box until the country is its one match, and adds it with Enter. (Arrow keys and
 * clicks in the list are React Aria's own; in this test frame its list can close or move under
 * them, which it never does on the page, so the step's own tests click.)
 */
async function add(typed: string, name: string) {
  await userEvent.fill(box(), typed);
  await expect.element(page.getByRole('option', { name, exact: true })).toBeVisible();
  await userEvent.keyboard('{Enter}');
}

describe('where can you already work?', () => {
  it('suggests a country with nothing chosen, and a number key chooses its answer, kept only by saving', async () => {
    const { onSave } = show([{ country: 'NG', choice: null }]);
    await expect.element(answer('Nigeria', 'No sponsorship needed')).not.toBeChecked();
    await expect.element(answer('Nigeria', 'I’ll need sponsorship later')).not.toBeChecked();
    await expect.element(page.getByText('Press 1 or 2, then Save')).toBeVisible();

    await userEvent.keyboard('1');
    await expect.element(answer('Nigeria', 'No sponsorship needed')).toBeChecked();
    // The other key puts a slip right, from the answer the first one took focus to.
    await userEvent.keyboard('2');
    await expect.element(answer('Nigeria', 'I’ll need sponsorship later')).toBeChecked();
    await expect.element(answer('Nigeria', 'I’ll need sponsorship later')).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    await expect.poll(() => onSave.mock.calls).toEqual([[[{ country: 'NG', choice: 'later' }]]]);
  });

  it('numbers the answers down the rows, as many rows as the digits reach', async () => {
    const countries = ['NG', 'KE', 'GH', 'ZA', 'EG'];
    show(countries.map((country) => ({ country, choice: null })));
    await expect.element(page.getByText('Press 1 to 8, then Save')).toBeVisible();
    const key = (country: string, words: string) =>
      answer(country, words).element().getAttribute('aria-keyshortcuts');
    expect(key('Nigeria', 'No sponsorship needed')).toBe('1');
    expect(key('South Africa', 'I’ll need sponsorship later')).toBe('8');
    expect(key('Egypt', 'No sponsorship needed')).toBeNull();

    await userEvent.keyboard('4');
    await expect.element(answer('Kenya', 'I’ll need sponsorship later')).toBeChecked();
    await userEvent.keyboard('9');
    await expect.element(answer('Egypt', 'No sponsorship needed')).not.toBeChecked();

    // With a row taken off, the ones under it take its numbers.
    await userEvent.click(page.getByRole('button', { name: 'Remove Nigeria' }));
    await expect.element(row('Nigeria')).not.toBeInTheDocument();
    expect(key('Kenya', 'No sponsorship needed')).toBe('1');
    expect(key('Egypt', 'I’ll need sponsorship later')).toBe('8');
  });

  it('leaves a digit typed into the country box to the box', async () => {
    show([{ country: 'NG', choice: null }]);
    await expect.element(row('Nigeria')).toBeVisible();
    // Found now: the box's open list hides the rest of the page from roles.
    const yes = answer('Nigeria', 'No sponsorship needed').element();
    await userEvent.click(box());
    await userEvent.keyboard('1');
    await expect.element(box()).toHaveValue('1');
    await expect.element(yes).not.toBeChecked();
  });

  it('sets each row’s cross beside its country’s name, so it reads as taking that one off', async () => {
    show([{ country: 'US', choice: 'yes' }]);
    await expect.element(page.getByRole('button', { name: 'Remove United States' })).toBeVisible();
    const name = page.getByText('United States', { exact: true }).element().getBoundingClientRect();
    const cross = page
      .getByRole('button', { name: 'Remove United States' })
      .element()
      .getBoundingClientRect();
    expect(cross.left - name.right).toBeGreaterThanOrEqual(0);
    expect(cross.left - name.right).toBeLessThan(24);
  });

  it('edges the answer not chosen at 3:1 beside the chosen one, in both themes', async () => {
    show([{ country: 'KE', choice: 'later' }]);
    await expect.element(answer('Kenya', 'I’ll need sponsorship later')).toBeChecked();
    const pill = answer('Kenya', 'No sponsorship needed').element().closest('label');
    const card = document.body.firstElementChild;
    if (pill === null || !(card instanceof HTMLElement)) throw new Error('The answer has no pill.');
    // On the step's card, as the page shows it.
    card.style.background = 'var(--panel)';

    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      const behind = getComputedStyle(card).backgroundColor;
      const { borderTopColor: edge } = getComputedStyle(pill);
      expect(contrast(edge, behind), theme).toBeGreaterThanOrEqual(3);
    }
  });

  it('fills the chosen answer with the colour of a picked answer, in both themes', async () => {
    show([{ country: 'KE', choice: 'later' }]);
    await expect.element(answer('Kenya', 'I’ll need sponsorship later')).toBeChecked();
    const chosen = answer('Kenya', 'I’ll need sponsorship later').element().closest('label');
    if (chosen === null) throw new Error('The answer has no pill.');
    const probe = document.createElement('div');
    probe.style.background = 'var(--primary)';
    probe.style.color = 'var(--on-primary)';
    document.body.append(probe);
    try {
      for (const theme of ['light', 'dark']) {
        document.documentElement.dataset['theme'] = theme;
        const { backgroundColor: fill, color: ink } = getComputedStyle(probe);
        await expect.poll(() => getComputedStyle(chosen).backgroundColor).toBe(fill);
        expect(getComputedStyle(chosen).color, theme).toBe(ink);
      }
    } finally {
      delete document.documentElement.dataset['theme'];
    }
  });

  it('starts a row the person answered before with that answer', async () => {
    show([{ country: 'KE', choice: 'later' }]);
    await expect.element(answer('Kenya', 'I’ll need sponsorship later')).toBeChecked();
  });

  it('adds a country as a row of its own, with focus on its first answer and the box empty', async () => {
    show([{ country: 'NG', choice: null }]);
    await add('United K', 'United Kingdom');

    await expect.element(answer('United Kingdom', 'No sponsorship needed')).toHaveFocus();
    await expect.element(box()).toHaveValue('');
    // A country listed isn't offered again, and the list says why.
    await userEvent.fill(box(), 'Nigeria');
    await expect
      .element(page.getByRole('option', { name: 'Nigeria', exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText('Nigeria is already on your list.')).toBeVisible();
  });

  it('adds the country written with Enter, or its one match, and saves nothing', async () => {
    const { onSave } = show([{ country: 'NG', choice: 'yes' }]);
    await userEvent.fill(box(), 'Canada');
    await userEvent.keyboard('{Enter}');
    await expect.element(answer('Canada', 'No sponsorship needed')).toHaveFocus();
    await expect.element(box()).toHaveValue('');
    // Just added, it isn't told it needs an answer yet.
    await expect
      .element(page.getByText('Choose one for Canada, or remove it.'))
      .not.toBeInTheDocument();

    await userEvent.fill(box(), 'United K');
    await userEvent.keyboard('{Enter}');
    await expect.element(row('United Kingdom')).toBeVisible();

    // Several match: the list stays for them to pick from.
    await userEvent.fill(box(), 'United');
    await userEvent.keyboard('{Enter}');
    await expect.element(box()).toHaveValue('United');
    await expect.element(page.getByText('Pick the country from the list.')).not.toBeInTheDocument();

    await userEvent.fill(box(), 'Atlantis');
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText('Pick the country from the list.')).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
    // The open list hides the rest from screen readers, so the rows are counted with what's hidden.
    expect(page.getByRole('radiogroup', { includeHidden: true }).elements()).toHaveLength(3);
  });

  it('names each row still unanswered on "Save", takes focus to the first, and keeps nothing', async () => {
    const { onSave } = show([
      { country: 'NG', choice: null },
      { country: 'GB', choice: null },
    ]);
    await save();

    await expect.element(page.getByText('Choose one for Nigeria, or remove it.')).toBeVisible();
    await expect
      .element(page.getByText('Choose one for the United Kingdom, or remove it.'))
      .toBeVisible();
    await expect.element(answer('Nigeria', 'No sponsorship needed')).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();

    // Answered, a row stops asking.
    await userEvent.click(row('Nigeria').getByText('No sponsorship needed'));
    await expect
      .element(page.getByText('Choose one for Nigeria, or remove it.'))
      .not.toBeInTheDocument();
  });

  it('takes answers by press or by arrow keys, and keeps them in their order on "Save"', async () => {
    const { onSave } = show([
      { country: 'NG', choice: null },
      { country: 'GB', choice: null },
    ]);
    await userEvent.click(row('Nigeria').getByText('No sponsorship needed'));
    await userEvent.click(row('United Kingdom').getByText('No sponsorship needed'));
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(answer('United Kingdom', 'I’ll need sponsorship later')).toBeChecked();
    await save();

    expect(onSave).toHaveBeenCalledWith([
      { country: 'NG', choice: 'yes' },
      { country: 'GB', choice: 'later' },
    ]);
  });

  it('hands focus to the next row when one is taken off, and to the box after the last', async () => {
    show([
      { country: 'NG', choice: null },
      { country: 'CL', choice: 'yes' },
    ]);
    await userEvent.click(page.getByRole('button', { name: 'Remove Nigeria' }));
    await expect.element(row('Nigeria')).not.toBeInTheDocument();
    // Chile's answer, where Tab would land in it.
    await expect.element(answer('Chile', 'No sponsorship needed')).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'Remove Chile' }));
    await expect.element(box()).toHaveFocus();
  });

  it('keeps none when every row is taken off', async () => {
    const { onSave } = show([{ country: 'NG', choice: null }]);
    await userEvent.click(page.getByRole('button', { name: 'Remove Nigeria' }));
    await save();
    expect(onSave).toHaveBeenCalledWith([]);
  });

  it('adds a country written in full but never picked, and asks about words that name none', async () => {
    const { onSave } = show([{ country: 'NG', choice: 'yes' }]);
    // Leaving the box keeps what was written in it, for "Save" to read.
    await userEvent.fill(box(), 'Atlantis');
    await userEvent.tab();
    await save();
    await expect.element(page.getByText('Pick the country from the list.')).toBeVisible();
    await expect.element(box()).toHaveFocus();

    await userEvent.fill(box(), 'Canada');
    await userEvent.tab();
    await save();
    await expect.element(row('Canada')).toBeVisible();
    await expect.element(box()).toHaveValue('');
    await expect.element(page.getByText('Choose one for Canada, or remove it.')).toBeVisible();
    await expect.element(answer('Canada', 'No sponsorship needed')).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('offers the EU and EEA as one row, and none of its countries once it is listed', async () => {
    show([]);
    await add('Europe', 'European Union and EEA (30 countries)');
    await expect.element(answer('EU and EEA', 'No sponsorship needed')).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Remove EU and EEA' })).toBeVisible();

    // Its countries are answered by it, so they aren't offered on their own, and the list says
    // why, from the first letters on.
    await userEvent.fill(box(), 'Germ');
    await expect
      .element(page.getByText('Germany is in the EU and EEA, already on your list.'))
      .toBeVisible();
    await userEvent.fill(box(), 'Atlantis');
    await expect.element(page.getByText('Nothing matches.')).toBeVisible();
  });

  it('reads the EU and EEA written out, and names it in its message', async () => {
    const { onSave } = show([]);
    await userEvent.fill(box(), 'EU/EEA');
    await userEvent.tab();
    await save();
    await expect.element(row('EU and EEA')).toBeVisible();
    await expect
      .element(page.getByText('Choose one for the EU and EEA, or remove it.'))
      .toBeVisible();

    await userEvent.click(row('EU and EEA').getByText('No sponsorship needed'));
    await save();
    expect(onSave).toHaveBeenCalledWith([{ country: 'EU', choice: 'yes' }]);
  });

  it('can wait for a form to ask', async () => {
    const { onLater, onSave } = show([{ country: 'NG', choice: null }]);
    await userEvent.click(page.getByRole('button', { name: 'Ask me when it comes up' }));
    expect(onLater).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });
});
