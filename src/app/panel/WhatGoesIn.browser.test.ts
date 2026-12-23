import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Proposed } from './proposed';
import { WhatGoesIn } from './WhatGoesIn';

/* "What goes in" on its own, with a made-up form's questions. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The list, as wide as the panel's body at its narrowest; folded once they've filled a form. */
function show(rows: readonly Proposed[], fold = false) {
  const host = document.createElement('div');
  host.style.width = '288px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(WhatGoesIn, { rows, fold }));
  });
  return host;
}

const SPONSOR =
  'Will you now or in the future require sponsorship for an employment visa to work in the country where this role is based?';

/** A made-up form's rows: four contact details, the resume, a kept answer and a doubt. */
const FORM: Proposed[] = [
  {
    id: 'e1',
    asked: 'First name',
    value: 'Linnea',
    from: 'profile',
    sure: true,
    topic: 'first-name',
  },
  {
    id: 'e2',
    asked: 'Last name',
    value: 'Okafor',
    from: 'profile',
    sure: true,
    topic: 'last-name',
  },
  { id: 'e3', asked: 'Resume/CV', value: 'linnea-okafor.pdf', from: 'file', sure: true },
  {
    id: 'e4',
    asked: 'Email',
    value: 'linnea@example.com',
    from: 'profile',
    sure: true,
    topic: 'email',
  },
  {
    id: 'e5',
    asked: 'Phone',
    value: '+44 7700 900123',
    from: 'profile',
    sure: true,
    topic: 'phone',
  },
  {
    id: 'e6',
    asked: 'City',
    value: 'Leeds, England',
    from: 'profile',
    sure: false,
    topic: 'city',
  },
  { id: 'e7', asked: 'Notice period', value: 'Four weeks', from: 'kept', sure: true },
];

describe('what goes in', () => {
  it('shows every row before they’ve had fillfree fill a form', async () => {
    show(FORM);
    const rows = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect.element(rows.first()).toBeVisible();
    expect(rows.elements()).toHaveLength(7);
    expect(page.getByText('Your details').query()).toBeNull();
  });

  it('folds the contact details into one row once they have, until “Show them”, and again at “Hide them”', async () => {
    show(FORM, true);
    const rows = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    const details = rows.nth(1);
    await expect
      .element(details)
      .toHaveTextContent('Your detailsShow themFirst name, last name, email and phone');
    // The doubt keeps its row with the profile's, the kept answer and the resume theirs, each
    // under where it came from.
    const folded = ['Notice period', 'Your detailsShow them', 'City', 'Resume/CV'];
    expect(rows.elements().map((row) => row.firstElementChild?.textContent)).toEqual(folded);
    // The link sits on the line it ends, which is no taller for it than a question's line.
    const head = details.element().firstElementChild?.getBoundingClientRect();
    const line = rows.nth(2).element().firstElementChild?.getBoundingClientRect();
    expect(head?.height).toBe(line?.height);

    await userEvent.click(page.getByRole('button', { name: 'Show them' }));
    // Each in its place, the first taking the keyboard from the link that's gone, its line ending
    // in "Hide them" where "Show them" was, no taller for it.
    expect(rows.elements().map((row) => row.firstElementChild?.textContent)).toEqual([
      'Notice period',
      'First nameHide them',
      'Last name',
      'Email',
      'Phone',
      'City',
      'Resume/CV',
    ]);
    await expect.element(details).toHaveFocus();
    const shownHead = details.element().firstElementChild?.getBoundingClientRect();
    expect(shownHead?.height).toBe(line?.height);
    const hide = page.getByRole('button', { name: 'Hide them' }).element().getBoundingClientRect();
    const row = details.element().getBoundingClientRect();
    expect(Math.round(hide.right)).toBe(Math.round(row.right));

    await userEvent.click(page.getByRole('button', { name: 'Hide them' }));
    expect(rows.elements().map((row) => row.firstElementChild?.textContent)).toEqual(folded);
    await expect.element(page.getByRole('button', { name: 'Show them' })).toHaveFocus();
  });

  it('says where each row comes from once, over its rows, the kept answers first', async () => {
    show(
      [
        ...FORM,
        {
          id: 'e8',
          asked: 'Why us?',
          value: 'The crossing.',
          from: 'kept',
          company: 'Tern Line',
          sure: true,
        },
        { id: 'e9', asked: 'Start date', value: 'In June', from: 'kept', sure: true },
        { id: 'e10', asked: 'Cover letter', value: 'letter.pdf', from: 'letter', sure: true },
      ],
      true,
    );
    const list = page.getByRole('region', { name: 'What goes in' });
    await expect.element(list.getByRole('group').first()).toBeVisible();
    const groups = list.getByRole('group').elements();
    const named = (group: Element) =>
      document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent;
    const asked = (group: Element) =>
      [...group.querySelectorAll('li')].map((row) => row.firstElementChild?.textContent);
    expect(groups.map((group) => [named(group), asked(group)])).toEqual([
      ['From your answers on earlier forms', ['Notice period', 'Start date']],
      ['From your answer for Tern Line', ['Why us?']],
      ['From your profile', ['Your detailsShow them', 'City']],
      ['From your documents', ['Resume/CV', 'Cover letter']],
    ]);
    // No row says it again.
    expect(list.getByText(/^From your answer/).elements()).toHaveLength(2);
  });

  it('folds nothing where only one row is a contact detail', async () => {
    show(
      FORM.filter(({ id }) => !['e2', 'e4', 'e5'].includes(id)),
      true,
    );
    const profile = page
      .getByRole('region', { name: 'What goes in' })
      .getByRole('group', { name: 'From your profile' });
    await expect
      .element(profile.getByRole('listitem').first())
      .toHaveTextContent('First nameLinnea');
    expect(page.getByText('Your details').query()).toBeNull();
  });

  it('says a date in words, as the browser’s language writes one, on one line', async () => {
    show([{ id: 'e1', asked: 'Start date', value: '2027-03-01', from: 'profile', sure: true }]);
    const row = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem').first();
    await expect.element(row).toBeVisible();
    // The test browser's language is American English.
    expect(row.element().textContent).toContain('March\u00a01,\u00a02027');
  });

  it('shows each question whole in the form’s words, wrapping, however long', async () => {
    const host = show([
      { id: 'e1', asked: 'First name', value: 'Linnea', from: 'profile', sure: true },
      { id: 'e2', asked: SPONSOR, value: 'No', from: 'saved', sure: true },
    ]);
    const rows = page.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect.element(rows.nth(1)).toBeVisible();

    // The whole question, where the end of it says what the answer means.
    const question = rows.nth(1).getByText(SPONSOR, { exact: true });
    await expect.element(question).toBeVisible();
    expect(rows.nth(1).element().textContent).not.toContain('…');

    // It wraps within the list rather than running past it: three lines or more at this width,
    // where "First name" takes one.
    const one = rows.nth(0).getByText('First name', { exact: true }).element();
    const whole = question.element().getBoundingClientRect();
    expect(whole.height).toBeGreaterThan(one.getBoundingClientRect().height * 2.5);
    expect(whole.right).toBeLessThanOrEqual(host.getBoundingClientRect().right);
  });

  it('breaks a question with no spaces in it, as an address, inside the list', async () => {
    const asked = 'Portfolio (https://example.com/work/harbourpilot/ferrytimetablesredrawn)';
    const host = show([{ id: 'e1', asked, value: 'Linnea', from: 'profile', sure: true }]);
    const question = page.getByText(asked, { exact: true });
    await expect.element(question).toBeVisible();
    // Where its words are drawn, not its box, which the list stretches to its own width.
    const words = document.createRange();
    words.selectNodeContents(question.element());
    expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(
      host.getBoundingClientRect().right,
    );
  });
});
