import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { ApplicationsHead, type HeadShown } from './ApplicationsHead';
import type { Card } from './board';
import { firstDayOf, weekOf } from './weekly-goal';

/* The Applications page's head over a made-up deck officer's applications, in each of its states. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 16, 10).getTime();
const { from } = weekOf(NOW, firstDayOf());
/** A moment in the week before this one, whatever day the browser's week starts on. */
const LAST_WEEK = from - 2 * 24 * 60 * 60 * 1000;

const card = (id: string, sentAt: number | undefined, due: Card['due'] = []): Card => ({
  id,
  stage: sentAt === undefined ? 'saved' : 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: sentAt !== undefined, at: sentAt ?? NOW },
  came: NOW,
  due,
});

/** The head over `shown`, with both its ways where `ways`; what they were asked is in `asked`. */
function show(shown: HeadShown, ways = true) {
  const asked: string[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(ApplicationsHead, {
        shown,
        now: NOW,
        ...(ways
          ? {
              onAdd: () => asked.push('add'),
              onImport: () => asked.push('import'),
            }
          : {}),
      }),
    );
  });
  return { asked };
}

const head = () => page.getByRole('banner');
/** The head's line, its sentence, then its actions' words, in order. */
const words = () =>
  [...head().element().querySelectorAll('p, button')].map((each) => each.textContent);

describe('the Applications head', () => {
  it('counts what’s in play, names the soonest next step, and says the week under it', async () => {
    show([
      card('a1', NOW - 60 * 60 * 1000, [
        { id: 's1', words: 'Send the references', due: '2026-12-18', at: 1 },
      ]),
      card('a2', from + 60 * 1000, [
        { id: 's2', words: 'Follow up about the role', due: '2026-12-17', at: 1 },
      ]),
      card('a3', LAST_WEEK),
      card('a4', undefined),
    ]);
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual([
      '3 in play.',
      // Due the day after: said as tomorrow, as an interview beside it would be.
      'Next: Follow up about the role. Due tomorrow.',
      '3 sent so far, 2 this week',
      'Add an application',
      'Import a CSV',
    ]);
    // The number is the thing: on the highlighter, the line's only painted words.
    // The figure is a tally's, which can move; the highlighter holds it and nothing else.
    const marked = head().getByText('3', { exact: true }).first().element().parentElement;
    expect(marked?.textContent).toBe('3');
    expect(marked && getComputedStyle(marked).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  it('leads with what’s in play where none was sent this week, and says none has gone yet', async () => {
    show([card('a3', LAST_WEEK), card('a4', undefined)]);
    await expect.element(head().getByText('1 in play.')).toBeVisible();
    expect(words()).toEqual([
      '1 in play.',
      'Sent and still open, from Applied to Offer.',
      '1 sent so far, none yet this week',
      'Add an application',
      'Import a CSV',
    ]);
  });

  it('moves its line’s number and the week’s as they change while shown, still as it opens', async () => {
    await withMotion();
    show([card('a1', NOW - 60 * 1000)]);
    /** Each count moving in the head, as its way and the figure it leaves. */
    const moving = () =>
      [...head().element().querySelectorAll('[data-way]')].map((tally) => [
        tally.getAttribute('data-way'),
        tally.getAttribute('data-was'),
      ]);
    await expect.element(page.getByText('1 in play.')).toBeVisible();
    expect(words()).toContain('1 sent so far, this week');
    expect(moving()).toEqual([]);

    flushSync(() => {
      root?.render(
        createElement(ApplicationsHead, {
          shown: [card('a1', NOW - 60 * 1000), card('a2', NOW - 2 * 60 * 1000)],
          now: NOW,
        }),
      );
    });
    await expect.element(page.getByText('2 in play.')).toBeVisible();
    expect(words()).toContain('2 sent so far, all this week');
    expect(moving()).toEqual([
      ['up', '1'],
      ['up', '1'],
    ]);
  });

  describe('with an application at Offer', () => {
    /** `id` at Offer from `company`, there since `came` minutes after NOW. */
    const offer = (id: string, company: string, came = 0, due: Card['due'] = []): Card => ({
      ...card(id, NOW - 60 * 1000, due),
      stage: 'offer',
      company,
      came: NOW + came * 60 * 1000,
    });
    /** The head drawn again over `shown`. */
    const again = (shown: HeadShown) => {
      flushSync(() => {
        root?.render(createElement(ApplicationsHead, { shown, now: NOW }));
      });
    };
    /**
     * The line's word on the highlighter, whether it's sweeping in, and how long its sweep's
     * animations take (the yellow, and the word inked where it has reached), each length once.
     */
    const marked = () => {
      const word = head().element().querySelector('p [data-size="step"]');
      const sweep = word
        ?.getAnimations({ subtree: true })
        .map((each) => each.effect?.getComputedTiming().duration);
      return [word?.textContent, word?.hasAttribute('data-sweep') ?? false, [...new Set(sweep)]];
    };

    it('leads with it, then says what else is in play and the next step, still as it opens', async () => {
      await withMotion();
      show([
        offer('a1', 'Northwind Freight', 0, [
          { id: 's1', words: 'Reply to the offer', due: '2026-12-18', at: 1 },
        ]),
        card('a2', NOW - 60 * 1000),
      ]);
      await expect.element(page.getByText('an offer from Northwind Freight.')).toBeVisible();
      expect(words().slice(0, 2)).toEqual([
        'an offer from Northwind Freight.',
        '1 more in play. Next: Reply to the offer. Due Dec\u00a018.',
      ]);
      expect(marked()).toEqual(['offer', false, []]);
    });

    it('sweeps its word in as one reaches Offer while it’s open, and goes back at once as it leaves', async () => {
      await withMotion();
      const applied = [card('a1', NOW - 60 * 1000), card('a2', NOW - 2 * 60 * 1000)];
      show(applied);
      await expect.element(page.getByText('2 in play.')).toBeVisible();

      const offered = [offer('a1', 'Northwind Freight'), applied[1] ?? card('a2', NOW)];
      again(offered);
      expect(words()[0]).toBe('an offer from Northwind Freight.');
      expect(marked()).toEqual(['offer', true, [560]]);

      again(applied);
      expect(words()[0]).toBe('2 in play.');
      expect(marked()).toEqual(['2', false, []]);

      // Back again, it sweeps again.
      again(offered);
      expect(marked()).toEqual(['offer', true, [560]]);
    });

    it('names a second offer as it comes, sweeping again', async () => {
      await withMotion();
      const first = offer('a1', 'Northwind Freight', 1);
      show([first, card('a2', NOW - 60 * 1000)]);
      await expect.element(page.getByText('an offer from Northwind Freight.')).toBeVisible();
      again([first, offer('a2', 'Harbour Ferries', 2)]);
      expect(words()[0]).toBe('2 offers, from Northwind Freight and Harbour Ferries.');
      expect(marked()).toEqual(['offers', true, [560]]);
    });
  });

  it('draws the week’s days without a goal, a day done for each day one went', async () => {
    show([card('a1', NOW - 60 * 60 * 1000), card('a3', LAST_WEEK), card('a4', undefined)]);
    await expect.element(head().getByText('2 in play.')).toBeVisible();
    expect(words()).toContain('2 sent so far, 1 this week');
    const days = [...head().element().querySelectorAll('[data-state]')];
    expect(days).toHaveLength(7);
    // Wednesday the 16th: today, and the day the one went.
    const today = days.findIndex((day) => day.hasAttribute('data-today'));
    expect(days.map((day) => day.getAttribute('data-state'))).toEqual(
      days.map((_, index) => (index === today ? 'done' : 'upcoming')),
    );
    expect(days[today]?.textContent).toBe('W');
  });

  it('counts those sent so far where none is in play, then those saved, never none', async () => {
    show([{ ...card('a5', LAST_WEEK), stage: 'rejected' }, card('a4', undefined)]);
    await expect.element(head().getByText('1 sent so far.')).toBeVisible();
    // Said once, by its line: the week doesn't say how many again.
    expect(words().slice(0, 3)).toEqual([
      '1 sent so far.',
      'Sent by fillfree or by you, none in play now.',
      'None sent yet this week',
    ]);
    root?.unmount();
    document.body.replaceChildren();

    show([card('a4', undefined), card('a6', undefined)]);
    await expect.element(head().getByText('2 saved.')).toBeVisible();
    expect(words().slice(0, 2)).toEqual(['2 saved.', 'Saved to apply to.']);
  });

  it('is the page’s empty state with no applications, keeping its ways', async () => {
    const { asked } = show('empty');
    expect(words()).toEqual([
      'no applications yet.',
      'Applications you send with fillfree show up here by themselves.',
      'Add an application',
      'Import a CSV',
    ]);
    await userEvent.click(page.getByRole('button', { name: 'Add an application' }));
    expect(asked).toEqual(['add']);
  });

  it('keeps its empty sentence to one line beside the picture, in the head a 1280px window gives', async () => {
    await page.viewport(1280, 900);
    onTestFinished(() => page.viewport(414, 896));
    show('empty');
    // The head as the dashboard draws it at 1280: the window less the rail.
    const header = head().element();
    if (!(header instanceof HTMLElement)) throw new Error('No head');
    header.style.width = '1024px';
    await document.fonts.ready;
    const picture = header.lastElementChild;
    expect(picture?.getAttribute('aria-hidden')).toBe('true');
    expect(picture === null ? 'none' : getComputedStyle(picture).display).not.toBe('none');
    const [, sentence] = header.querySelectorAll('p');
    if (sentence === undefined) throw new Error('No sentence');
    const range = document.createRange();
    range.selectNodeContents(sentence);
    const tops = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
    expect(tops.size).toBe(1);
  });

  it('holds the line’s place while the board is read, and keeps only its ways where it can’t be', async () => {
    show('loading');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual([]);
    root?.unmount();
    document.body.replaceChildren();

    show('unread');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual(['Add an application', 'Import a CSV']);
  });

  it('fades its line in where its place was held from part of the way, so no frame shows neither', async () => {
    await withMotion();
    show('loading');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    flushSync(() => {
      root?.render(createElement(ApplicationsHead, { shown: [card('a1', NOW)], now: NOW }));
    });

    const line = head().getByText('1 in play.').element();
    const [fade] = line.getAnimations();
    fade?.pause();
    if (fade !== undefined) fade.currentTime = 0;
    expect(getComputedStyle(line).opacity).toBe('0.4');
  });

  it('offers no ways where neither adding nor importing is there', async () => {
    show([card('a1', NOW)], false);
    await expect.element(head().getByText('1 in play.')).toBeVisible();
    expect(head().getByRole('button').elements()).toHaveLength(0);
  });
});
