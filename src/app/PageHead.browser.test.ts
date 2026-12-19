import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { lineOf, wordsIn } from '../ui/browser-test-baseline';
import { Button } from '../ui/components/Button';
import { HeadWays } from './PageHead';

/* A working page's head: its ways to start, on the brand ground as the head draws them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

describe('a head’s ways to start', () => {
  it('sets “or” on the baseline of the link it leads into, in its own smaller type', async () => {
    const host = document.createElement('div');
    host.dataset['surface'] = 'brand';
    host.style.width = '800px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(HeadWays, {
          main: createElement(Button, { variant: 'cta', children: 'Add an application' }),
          others: createElement(Button, { variant: 'link', children: 'Import a CSV' }),
        }),
      );
    });
    const link = page.getByRole('button', { name: 'Import a CSV' });
    await expect.element(link).toBeVisible();

    const or = lineOf(wordsIn(host, 'or'));
    const way = lineOf(wordsIn(link.element(), 'Import a CSV'));
    expect(or.size).toBeLessThan(way.size);
    expect(or.baseline).toBeCloseTo(way.baseline, 1);
  });
});
