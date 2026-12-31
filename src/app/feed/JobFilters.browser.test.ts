import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { AllOf, SearchedBy } from '../../job-board/job-list';
import { JobFilters } from './JobFilters';

/** Jobs that ask for a language and say something of a visa, so that every filter is offered. */
const ALL: AllOf = {
  count: 3,
  everywhere: 3,
  hasKept: false,
  boards: 1,
  sources: [{ value: 'Lever', count: 3 }],
  currencies: ['SEK'],
  moving: { sponsors: 1, could: 1, helps: 1, either: 1, 'not-ruled-out': 3 },
  languages: [{ asked: ['Swedish'], count: 1 }],
};

it('says which is about to be searched by as its choices open, and not before', async () => {
  const reached: SearchedBy[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  onTestFinished(() => {
    shown.unmount();
    host.remove();
  });
  flushSync(() => {
    shown.render(
      createElement(JobFilters, {
        search: {},
        all: ALL,
        onChange: () => undefined,
        onReach: (by) => reached.push(by),
        onTitleGone: () => undefined,
      }),
    );
  });
  const filters = page.getByRole('group', { name: 'Filters' }).getByRole('button');
  const said: [string, SearchedBy[]][] = [];
  for (const pill of filters.all()) {
    await userEvent.hover(pill);
    const before = reached.splice(0);
    await userEvent.click(pill);
    await expect.element(page.getByRole('dialog').first()).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(pill).toHaveFocus();
    said.push([pill.element().textContent, [...before, ...reached.splice(0)]]);
  }
  expect(said).toEqual([
    ['Way of working', ['work']],
    ['Level', ['levels']],
    ['Visa and moving', ['moving']],
    ['Language', ['languages']],
    ['Pay', ['pay']],
    ['Posted', ['posted']],
    ['Found on', ['foundOn']],
  ]);
});
