import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import type { Card } from '../applications/board';
import type { Live } from '../live';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';
import type { Kept, Sends } from './finish-week';
import { finishLayout, shownOf, stampOf } from './finish.fixture';
import type { Search } from './search-glance';

/*
 * The side panel's finish beside a form (DESIGN 7, "The finish"): once a fill leaves nothing for
 * the person, what it filled in bold over what's theirs, with the stamp beside it, and no
 * "Fill and answer with my AI". A made-up employer's board and form.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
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

const WHY = 'What draws you to working on the water?';

const ADDRESS = 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702';

/** A value kept read, set as the test says. */
function held<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  const view: Live<T> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    value: () => value,
  };
  const set = (next: T) => {
    value = next;
    for (const listener of listeners) listener();
  };
  return { view, set };
}

/** An application sent today, as the week counts it. */
const sentToday = (id: string): Card => ({
  id,
  stage: 'applied',
  title: 'Tide Clerk',
  day: { sent: true, at: Date.now() },
  came: Date.now(),
  due: [],
});

/**
 * The sends as fillfree keeps them: `sent` applications this week against `goal`, and the page's
 * application as `kept` says; "I sent it" sends it, and the week counts it.
 */
function sendsOf({
  sent,
  goal,
  kept,
  before = () => Promise.resolve(),
}: {
  sent: number;
  goal: number | null;
  kept: Kept;
  /** What happens first as "I sent it" is kept: it waits, or fails. */
  before?: () => Promise<void>;
}) {
  const cards = Array.from({ length: sent }, (_, at) => sentToday(`a${String(at)}`));
  const search = held<Search | 'unread' | undefined>({ cards, goal });
  const page = held<Kept | undefined>(kept);
  const pressed: string[] = [];
  const sends: Sends = {
    search: search.view,
    keptAt: (address) => (address === ADDRESS ? page.view : held<Kept | undefined>('none').view),
    sentByThem: async (address) => {
      pressed.push(address);
      await before();
      page.set('sent');
      search.set({ cards: [...cards, sentToday('here')], goal });
    },
  };
  return { sends, pressed };
}

/** The side panel beside a form on a board, with the agent there to offer. */
async function beside(form: Field[], sends?: Sends) {
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: ADDRESS,
  };
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: made.app,
        agent,
        onAddResume: () => undefined,
        ...(sends === undefined ? {} : { sends }),
      }),
    );
  });
  await settled();
  return made;
}

const status = () => page.getByRole('status').first();
const apply = () => page.getByRole('button', { name: 'Fill and answer with my AI' });

describe('the side panel’s finish', () => {
  it('once a fill leaves nothing for them: the brand’s card, its line with the word on the highlighter over what’s theirs, the stamp in its corner, and no “Fill and answer with my AI”', async () => {
    const made = await beside([field('e1', 'First name'), field('e2', 'Email')]);
    await expect.element(apply()).toBeVisible();
    // The same status element before and after, so the change is heard.
    const before = status().element();
    expect(stampOf(before)).toBeUndefined();

    await made.app.fill();
    await settled();

    await expect
      .element(status())
      .toHaveTextContent('Filled all 2 fields. Check it before you go on.');
    expect(status().element()).toBe(before);
    // Heard whole, as before; for the eye, the brand's display line.
    expect(shownOf(status().element())).toEqual({ line: 'all 2 filled.', marked: 'filled.' });
    const stamp = stampOf(status().element());
    if (stamp === undefined) throw new Error('no stamp');
    // At a card's size, with a card's corners, as "answer once" finished has it.
    expect(getComputedStyle(stamp).width).toBe('64px');
    expect(getComputedStyle(stamp).borderRadius).toBe('15px');
    const { brand, fromCorner, room, nextUnder } = await finishLayout(status().element());
    expect(brand).toBe(true);
    expect(fromCorner).toBeLessThanOrEqual(24);
    expect(room).toBeGreaterThan(8);
    expect(nextUnder).toBeGreaterThanOrEqual(0);
    expect(apply().elements()).toHaveLength(0);
    // What it did, and the way to take it back, stay.
    await expect.element(page.getByRole('button', { name: 'Undo the fill' })).toBeVisible();
  });

  it('while anything is left for them: the line as it was, no stamp, and “Fill and answer with my AI” still offered', async () => {
    const made = await beside([
      field('e1', 'First name'),
      field('e2', 'Email'),
      field('e3', WHY, { kind: 'longText', limits: { maxLength: 600 } }),
    ]);
    await made.app.fill();
    await settled();

    await expect.element(status()).toHaveTextContent('Filled 2 of 3 fields. 1 left for you.');
    expect(shownOf(status().element())).toBeUndefined();
    expect(stampOf(status().element())).toBeUndefined();
    await expect.element(apply()).toBeVisible();
  });
});

const sentIt = () => page.getByRole('button', { name: 'I sent it' });
const card = () => {
  const found = status().element().closest('[data-finish]');
  if (found === null) throw new Error('no card');
  return found;
};
/** The week's segments on the card: each done or not, and the one filling, if any. */
const segmentsOf = () =>
  Array.from(card().querySelectorAll('[data-state]'), (segment) =>
    segment.hasAttribute('data-filling') ? 'filling' : segment.getAttribute('data-state'),
  );

describe('the week on the finish card', () => {
  it('offers “I sent it” where the page’s application hasn’t gone, and pressed, says it went and fills the week’s next segment', async () => {
    const { sends, pressed } = sendsOf({ sent: 1, goal: 5, kept: 'kept' });
    const made = await beside([field('e1', 'First name'), field('e2', 'Email')], sends);
    // Not before the finish.
    expect(sentIt().elements()).toHaveLength(0);
    await made.app.fill();
    await settled();

    await expect.element(sentIt()).toBeVisible();
    expect(card().contains(sentIt().element())).toBe(true);
    await expect.element(page.getByText('1 of 5 sent this week')).toBeVisible();
    expect(segmentsOf()).toEqual(['done', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);

    await sentIt().click();
    await settled();

    expect(pressed).toEqual([ADDRESS]);
    await expect.element(status()).toHaveTextContent('Sent. It counts toward this week.');
    expect(shownOf(status().element())).toEqual({ line: 'sent.', marked: 'sent.' });
    expect(sentIt().elements()).toHaveLength(0);
    await expect.element(page.getByText('2 of 5 sent this week')).toBeVisible();
    expect(segmentsOf()).toEqual(['done', 'filling', 'upcoming', 'upcoming', 'upcoming']);
    // The pill went as it was pressed: focus is on the page's name, not lost.
    expect(document.activeElement).toBe(page.getByRole('heading', { level: 1 }).element());
  });

  it('says under “I sent it” where that couldn’t be kept, the keyboard still on it to try again', async () => {
    const goes: PromiseWithResolvers<undefined>[] = [];
    const { sends, pressed } = sendsOf({
      sent: 1,
      goal: 5,
      kept: 'kept',
      before: () => {
        const go = Promise.withResolvers<undefined>();
        goes.push(go);
        return go.promise;
      },
    });
    const made = await beside([field('e1', 'First name'), field('e2', 'Email')], sends);
    await made.app.fill();
    await settled();

    await sentIt().click();
    const saving = page.getByRole('button', { name: 'Saving' });
    await expect.element(saving).toBeVisible();
    await saving.click({ force: true });
    expect(pressed).toHaveLength(1);
    goes[0]?.reject(new Error('The disk is full.'));

    const said = page.getByText('Couldn’t mark it sent. Try again.');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Couldn’t mark it sent. Try again.');
    expect(card().contains(page.getByRole('alert').element())).toBe(true);
    await expect.element(sentIt()).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await expect.element(said).not.toBeInTheDocument();
    goes[1]?.resolve(undefined);
    await expect.element(status()).toHaveTextContent('Sent. It counts toward this week.');
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('where the page’s application has gone, or there’s none kept, shows the week with no pill', async () => {
    for (const kept of ['sent', 'none'] as const) {
      const { sends } = sendsOf({ sent: 2, goal: 5, kept });
      const made = await beside([field('e1', 'First name')], sends);
      await made.app.fill();
      await settled();

      await expect.element(page.getByText('2 of 5 sent this week')).toBeVisible();
      expect(sentIt().elements()).toHaveLength(0);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('with no goal, says the count alone, with no bar', async () => {
    const { sends } = sendsOf({ sent: 3, goal: null, kept: 'sent' });
    const made = await beside([field('e1', 'First name')], sends);
    await made.app.fill();
    await settled();
    await expect.element(page.getByText('3 sent this week')).toBeVisible();
    expect(segmentsOf()).toEqual([]);
  });

  it('with no goal and none sent this week, says nothing of the week', async () => {
    const { sends } = sendsOf({ sent: 0, goal: null, kept: 'sent' });
    const made = await beside([field('e1', 'First name'), field('e2', 'Email')], sends);
    await made.app.fill();
    await settled();
    await expect
      .element(status())
      .toHaveTextContent('Filled all 2 fields. Check it before you go on.');
    expect(card().textContent).not.toContain('sent this week');
  });
});
