import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Live } from '../live';
import { ApplicationsPage } from './ApplicationsPage';
import type { Reading } from './application-view';
import type { StartAsking } from './BeforeStart';
import type { Card } from './board';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';

/* "Download CSV" at the head of the board, over stand-ins for the file and the browser. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 16, 10).getTime();

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** None of the page's other ways is pressed here. */
const unused = () => Promise.reject(new Error('Not asked here.'));
const control: QueueControl = {
  on: fixed(false),
  start: () => Promise.resolve(),
  resume: () => undefined,
  stop: () => Promise.resolve(),
  keptAwake: unused,
};
const actions: QueueActions = {
  goTo: unused,
  closes: unused,
  skip: unused,
  carryOn: unused,
  allow: unused,
  sent: unused,
  chooseNoAi: unused,
  takeOut: unused,
  putBack: unused,
};
const asking: StartAsking = { asks: unused, save: unused, keep: unused, settle: unused };

const CARD: Card = {
  id: 'a1',
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Island Lines',
  day: { sent: true, at: NOW },
  came: NOW,
  due: [],
};

/** The page over `cards`, its CSV made by `csv`, each file it hands over kept in `saved`. */
function show(csv: () => Promise<string>, cards: readonly Card[] | 'unread' = [CARD]) {
  const saved: { name: string; text: string }[] = [];
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: fixed([]),
          board: fixed(cards),
          application: () => fixed<Reading>(undefined),
          moving: { move: unused, putBack: unused },
          changes: { note: unused, add: unused, replace: unused, take: unused, giveBack: unused },
          control,
          actions,
          asking,
          csv,
          save: (name, text) => {
            saved.push({ name, text });
          },
          now: () => NOW,
        }),
      ),
    );
  });
  return { saved };
}

const download = () => page.getByRole('button', { name: 'Download CSV' });
const logs = () => {
  const logged: { level: LogLevel; message: string }[] = [];
  restore = setLogSink((level, message) => logged.push({ level, message }));
  return logged;
};

describe('the CSV of applications', () => {
  it('hands the browser every application’s row, named by the day, and says where to find it', async () => {
    const { saved } = show(() => Promise.resolve('Title\r\nDeck Officer\r\n'));

    await userEvent.click(download());
    await expect
      .element(
        page.getByText(
          'CSV made: fillfree-applications-2026-12-16.csv. Look for it in your browser’s downloads.',
        ),
      )
      .toBeVisible();
    expect(saved).toEqual([
      { name: 'fillfree-applications-2026-12-16.csv', text: 'Title\r\nDeck Officer\r\n' },
    ]);
  });

  it('makes one at a time, a second press while it’s made doing nothing', async () => {
    let made: (text: string) => void = () => undefined;
    let asked = 0;
    const { saved } = show(
      () =>
        new Promise<string>((resolve) => {
          asked += 1;
          made = resolve;
        }),
    );

    await userEvent.click(download());
    await page.getByRole('button', { name: 'Making it' }).click({ force: true });
    made('Title\r\n');
    await expect.element(page.getByText(/^CSV made:/u)).toBeVisible();
    expect(asked).toBe(1);
    expect(saved).toHaveLength(1);
  });

  it('says where it can’t be made, with its code, its cause logged, and hands over nothing', async () => {
    const logged = logs();
    const { saved } = show(() =>
      Promise.reject(new Error('DatabaseClosedError: the database is closed')),
    );

    await userEvent.click(download());
    await expect
      .element(page.getByText('fillfree couldn’t make the CSV. Try again. Code E409.'))
      .toBeVisible();
    expect(saved).toEqual([]);
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: the CSV of applications wasn’t made'],
    ]);
  });

  it('isn’t offered with no applications', async () => {
    show(unused, []);
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    expect(download().elements()).toHaveLength(0);
  });

  it('isn’t offered where the applications couldn’t be read, as the file would fail as well', async () => {
    show(unused, 'unread');
    await expect.element(page.getByText('fillfree couldn’t read your applications.')).toBeVisible();
    expect(download().elements()).toHaveLength(0);
  });
});
