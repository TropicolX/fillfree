import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, FORM, panel, settled, TITLE } from './application-world';

/*
 * The window's edge where nothing is pinned (DESIGN 7, "A fade at the window's edge"): while a card
 * asks and on the quiet views, the view fades into the panel over the window's last 40px while it
 * runs on, and not once its end is in sight; where a footer is pinned, the footer's own fade does
 * it. A made-up employer's board and form, in a window shorter than the panel's content.
 */

let root: Root | undefined;

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  window.scrollTo(0, 0);
  await page.viewport(414, 896);
});

const READY = { state: { is: 'ready' }, title: TITLE } as const;
const agent: AgentPanel = {
  shown: () => READY,
  subscribe: () => () => undefined,
  apply: () => undefined,
  again: () => undefined,
  carryOn: () => undefined,
  stop: () => undefined,
  notAllowed: () => undefined,
  back: () => undefined,
  asked: () => undefined,
  show: () => Promise.resolve(false),
  put: () => undefined,
  tookOut: () => undefined,
};

/** The side panel in a window `height` tall, short by default, beside a form on a board, or beside
 * no form with `fresh`. */
async function shown({
  form,
  fresh,
  height = 480,
}: {
  form?: Field[];
  fresh?: ReactNode;
  height?: number;
}) {
  await page.viewport(380, height);
  const made = panel(form);
  made.world.beside =
    form === undefined
      ? { is: 'elsewhere' }
      : {
          is: 'application',
          tabId: 7,
          frame: 'board',
          title: TITLE,
          fields: form,
          address: 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702',
        };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: made.app,
        agent,
        onAddResume: () => undefined,
        fresh,
      }),
    );
  });
  await settled();
  return made;
}

/** The window's edge: what's after the panel's body. */
const edge = () => {
  const found = document.querySelector('main + *');
  if (!(found instanceof HTMLElement)) throw new Error('Nothing after the panel’s body.');
  return found;
};
/** Its fade, as the page has it now. */
const fade = () => {
  const found = edge().querySelector('[aria-hidden="true"]');
  if (found === null) throw new Error('The edge has no fade.');
  return found;
};
const opacity = () => getComputedStyle(fade()).opacity;
/** Its opacity at each of the next `count` frames. */
async function framesOf(count: number): Promise<string[]> {
  const seen: string[] = [];
  for (let frame = 0; frame < count; frame += 1) {
    seen.push(opacity());
    await new Promise((done) => requestAnimationFrame(done));
  }
  return seen;
}
/** New jobs, more of them than the short window holds. */
const MANY = createElement(
  'ul',
  null,
  Array.from({ length: 24 }, (_, at) =>
    createElement('li', { key: at }, createElement('button', null, `Deck hand ${String(at + 1)}`)),
  ),
);
/** A form with a question only the person can answer, fresh each time, as a fill writes into it. */
const ASKS = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Email'),
  field('e3', 'What draws you to working on the water?', {
    kind: 'longText',
    limits: { maxLength: 600 },
  }),
];

describe('the window’s edge', () => {
  it('fades what runs on under it while a card asks, and not once the end is in sight', async () => {
    const made = await shown({ form: ASKS() });
    await made.app.fill();
    await settled();
    await expect.element(page.getByText('One for you')).toBeVisible();
    expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight);
    // The window's last 40px, from clear to the panel's own colour, over the view.
    await expect.poll(opacity).toBe('1');
    const box = fade().getBoundingClientRect();
    expect(Math.round(box.bottom)).toBe(window.innerHeight);
    expect(box.height).toBe(40);
    expect(box.width).toBe(window.innerWidth);
    const look = getComputedStyle(fade());
    expect(look.backgroundImage).toMatch(/^linear-gradient\(/);
    const ground = edge().parentElement;
    if (ground === null) throw new Error('The edge is in nothing.');
    expect(look.backgroundImage).toContain(getComputedStyle(ground).backgroundColor);
    // A press there still reaches what's under it.
    expect(look.pointerEvents).toBe('none');

    window.scrollTo(0, document.documentElement.scrollHeight);
    await expect.poll(opacity).toBe('0');
    window.scrollTo(0, 0);
    await expect.poll(opacity).toBe('1');
  });

  it('stands down where a footer is pinned, as the footer fades the view over its own divider', async () => {
    await shown({ form: FORM() });
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
    expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight);
    expect(new Set(await framesOf(12))).toEqual(new Set(['0']));
  });

  it('comes in clear as a footer stops being pinned with the view’s end in sight, never at full strength first', async () => {
    const made = await shown({ form: ASKS(), height: 896 });
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
    // The footer pinned and the view's end in sight: nothing to fade.
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
    expect(new Set(await framesOf(6))).toEqual(new Set(['0']));
    // A card asks, so the footer goes back to the end of the view, still in sight.
    await made.app.fill();
    await expect.element(page.getByText('One for you')).toBeVisible();
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
    expect(new Set(await framesOf(12))).toEqual(new Set(['0']));
  });

  it('fades a view beside no form that runs on, and none that fits', async () => {
    await shown({ fresh: MANY });
    await expect.element(page.getByRole('button', { name: 'Deck hand 24' })).toBeInTheDocument();
    expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight);
    await expect.poll(opacity).toBe('1');
    root?.unmount();
    document.body.replaceChildren();

    await shown({ fresh: createElement('p', null, 'No new jobs today.') });
    await expect.element(page.getByText('No new jobs today.')).toBeVisible();
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
    await expect.poll(opacity).toBe('0');
  });

  it('counts the end in sight once the last of the view is, with only the body’s padding past it', async () => {
    await shown({ fresh: MANY });
    await expect.poll(opacity).toBe('1');
    // The last job whole on the window's edge, the 16px of padding under it out of the window.
    window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 12);
    const last = page.getByRole('button', { name: 'Deck hand 24' }).element();
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    await expect.poll(opacity).toBe('0');
  });

  it('scrolls what takes focus clear of the fade, never under it', async () => {
    await shown({ fresh: MANY });
    expect(getComputedStyle(document.documentElement).scrollPaddingBottom).toBe('40px');
    // One below the window, with more after it, so the view still runs on once it's in sight.
    window.scrollTo(0, 0);
    const next = page
      .getByRole('button', { name: /^Deck hand/ })
      .elements()
      .find((each) => each.getBoundingClientRect().top > window.innerHeight);
    if (!(next instanceof HTMLElement)) throw new Error('Every job is in the window.');
    next.focus();
    await expect.poll(opacity).toBe('1');
    expect(next.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight - 40);
  });
});
