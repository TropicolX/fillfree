import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Pages } from './Pages';

/* The pages of a long list (DESIGN 7, "The jobs in pages"). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The pages with `on` the one they're on, of `pages`, in a box `width` wide. */
function show(on: number, pages: number, width = 640) {
  const turned: number[] = [];
  const host = document.createElement('div');
  host.style.cssText = `width: ${String(width)}px; container-type: inline-size`;
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const draw = (each: number) => {
    flushSync(() => {
      shown.render(
        createElement(Pages, {
          page: each,
          pages,
          addressOf: (to) => `#/list?page=${String(to)}`,
          onTurn: (to) => turned.push(to),
        }),
      );
    });
  };
  draw(on);
  return { turned, draw };
}

const link = (name: string) => page.getByRole('link', { name, exact: true });
const names = () =>
  page
    .getByRole('link')
    .elements()
    .map((each) => each.textContent);

it('is a link to each page near this one, to the first and the last, and to those either side', () => {
  show(25, 1_792);
  expect(names()).toEqual(['Previous', '1', '24', '25', '26', '1,792', 'Next']);
  expect(link('Previous').element().getAttribute('href')).toBe('#/list?page=24');
  expect(link('Next').element().getAttribute('href')).toBe('#/list?page=26');
  expect(link('1,792').element().getAttribute('href')).toBe('#/list?page=1792');
  expect(link('25').element().getAttribute('aria-current')).toBe('page');
  expect(document.querySelectorAll('[aria-current]')).toHaveLength(1);
});

it('has no way past either end, and keeps its room so the rest stay where they are', () => {
  const { draw } = show(1, 61);
  expect(names()).toEqual(['1', '2', '3', '4', '5', '61', 'Next']);
  const at = () => link('5').element().getBoundingClientRect().left;
  const first = at();
  draw(2);
  expect(names()[0]).toBe('Previous');
  expect(at()).toBe(first);

  draw(60);
  const last = link('57').element().getBoundingClientRect().left;
  draw(61);
  expect(names().at(-1)).toBe('61');
  expect(link('57').element().getBoundingClientRect().left).toBe(last);
});

it('says a page is turned by a plain press, not by one that opens a tab or stays here', () => {
  const { turned } = show(2, 3);
  const press = (name: string, more: MouseEventInit = {}) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...more });
    // Heard by the page first, then kept from opening anything here.
    addEventListener(
      'click',
      (heard) => {
        heard.preventDefault();
      },
      { once: true },
    );
    link(name).element().dispatchEvent(event);
  };
  press('3', { ctrlKey: true });
  press('3', { metaKey: true });
  press('3', { shiftKey: true });
  press('2');
  expect(turned).toEqual([]);
  press('3');
  press('Previous');
  expect(turned).toEqual([3, 1]);
});

it('gives every one a 44px target, and its words up where there’s no room for them', () => {
  show(25, 1_792, 400);
  for (const each of page.getByRole('link').elements()) {
    const { width, height } = each.getBoundingClientRect();
    expect(width).toBeGreaterThanOrEqual(43.9);
    expect(height).toBeCloseTo(44, 0);
  }
  // Named still, and on one line.
  expect(link('Previous').element().getBoundingClientRect().width).toBeLessThan(60);
  const tops = page
    .getByRole('link')
    .elements()
    .map((each) => Math.round(each.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
});
