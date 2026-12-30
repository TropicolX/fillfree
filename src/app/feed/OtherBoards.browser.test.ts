import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { JobSearch } from '../../jobs/search';
import { OtherBoards } from './OtherBoards';

/* "Search other boards" alone, over a made-up search. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(search: JobSearch, country?: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(OtherBoards, { search, country }));
  });
}

const trigger = () => page.getByRole('button', { name: 'Search other boards' });
const panel = () => page.getByRole('dialog', { name: 'Your search on other boards' });
const link = (name: string) => panel().getByRole('link', { name: `${name}, opens in a new tab` });
const hrefOf = (name: string) => new URL(link(name).element().getAttribute('href') ?? '');

describe('the search on other boards', () => {
  it('opens a panel of links to the search on each board, each in a new tab, and closes back to the link', async () => {
    show({ role: 'Harbour pilot', where: 'Ystad', posted: 'week' });
    await userEvent.click(trigger());

    await expect.element(panel()).toBeVisible();
    // Its words in order: what it does, then each group's name, line and links.
    await expect
      .element(panel())
      .toHaveTextContent(
        [
          'Your search on other boards',
          'Each opens in a new tab, with your search where the board takes it. fillfree doesn’t read those pages.',
          'Jobs',
          'LinkedInIndeedWellfoundWork at a Startup',
          'Posts saying they’re hiring',
          'Fewer people answer a post than a listing.',
          'LinkedInX',
        ].join(''),
      );
    const named = [
      'Jobs on LinkedIn',
      'Jobs on Indeed',
      'Jobs on Wellfound',
      'Jobs on Work at a Startup',
      'Posts on LinkedIn saying they’re hiring',
      'Posts on X saying they’re hiring',
    ];
    for (const name of named) {
      await expect.element(link(name)).toHaveAttribute('target', '_blank');
      await expect.element(link(name)).toHaveAttribute('rel', 'noreferrer');
    }
    // Seen as the board's name, read aloud as what it opens.
    await expect.element(link('Jobs on LinkedIn')).toMatchTextContent(/^LinkedIn$/);
    await expect.element(link('Posts on X saying they’re hiring')).toMatchTextContent(/^X$/);
    expect(hrefOf('Jobs on LinkedIn').searchParams.get('keywords')).toBe('Harbour pilot');
    // "Ystad" names no country, and there's no profile's: Indeed's own site.
    expect(hrefOf('Jobs on Indeed').host).toBe('www.indeed.com');
    expect(hrefOf('Posts on X saying they’re hiring').searchParams.get('q')).toBe(
      'hiring "Harbour pilot" Ystad',
    );

    await userEvent.keyboard('{Escape}');
    await expect.element(panel()).not.toBeInTheDocument();
    await expect.element(trigger()).toHaveFocus();
  });

  it('asks for a role before it looks for posts saying they’re hiring', async () => {
    show({ where: 'Ystad' });
    await userEvent.click(trigger());

    await expect.element(link('Jobs on LinkedIn')).toBeVisible();
    await expect
      .element(panel())
      .toMatchTextContent(/Posts saying they’re hiringType a role or company to look for these\.$/);
    expect(
      panel()
        .getByRole('link', { name: /^Posts on/ })
        .elements(),
    ).toHaveLength(0);
  });

  it('opens Indeed’s site for the profile’s country where the search names none', async () => {
    show({ role: 'Harbour pilot' }, 'GB');
    await userEvent.click(trigger());
    expect(hrefOf('Jobs on Indeed').host).toBe('uk.indeed.com');
  });
});
