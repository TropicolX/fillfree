import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import type { Answered } from '../../tracker/record';
import { SidePanel } from '../SidePanel';
import { field, panel, settled, TITLE } from './application-world';
import { TICK_FIRST } from './cards';
import type { HandSent, HandSentsBeside } from './hand-sent';
import type { Saving } from './saving';

/*
 * The answers typed on a form's own page to questions fillfree left the person, offered in the
 * side panel once they sent it themselves (SPEC 4.2; DESIGN 7, "Answers typed on the page").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FORM = 'https://jobs.example/harbourline/deck-officer/apply';
const THANKS = 'https://jobs.example/harbourline/deck-officer/thanks';
const SPONSOR = 'Will you now or in the future require visa sponsorship?';
const WHY = 'Why do you want to join Harbourline?';
const START = 'When could you start?';

/** A stand-in for what's kept of each tab's send, changed by `send`. */
function sentsOf() {
  const kept = new Map<number, HandSent>();
  const watchers = new Set<() => void>();
  const sents: HandSentsBeside = {
    shown: (tabId) => Promise.resolve(kept.get(tabId)),
    watch: (_, heard) => {
      watchers.add(heard);
      return () => watchers.delete(heard);
    },
  };
  return {
    sents,
    send: (tabId: number, sent: HandSent) => {
      kept.set(tabId, sent);
      for (const heard of watchers) heard();
    },
  };
}

const saving: Saving = {
  keptAt: () => Promise.resolve(undefined),
  keepWhy: () => Promise.resolve(true),
  whyAt: () => Promise.resolve(undefined),
  save: () => Promise.reject(new Error('Not pressed in these tests.')),
};

/** What the form was sent with: the person's name, filled from their profile, and what they typed. */
const SENT: Answered[] = [
  { question: 'Full name', answer: 'Linnea Haverkamp' },
  { question: SPONSOR, answer: 'No' },
  { question: WHY, answer: 'I crewed the harbour ferries for six summers.' },
  { question: START, answer: 'In two weeks' },
];

/**
 * The side panel beside tab 7, at a job's form with the person's name, a question fillfree never
 * guesses, an open one and one their profile doesn't hold (`read`: the panel reads it first); then
 * the page after its send, with no form, kept as sent by hand as `r1`.
 */
async function sentFrom({
  read = true,
  sent = SENT,
  earlier = [],
  cannotKeep = false,
}: {
  read?: boolean;
  sent?: Answered[];
  earlier?: [string, string][];
  cannotKeep?: boolean;
} = {}) {
  const fields = [
    field('e1', 'Full name'),
    field('e2', SPONSOR),
    field('e3', WHY, { kind: 'longText' }),
    field('e4', START),
  ];
  const made = panel(read ? fields : []);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: read ? fields : [],
    address: read ? FORM : THANKS,
  };
  made.world.sentWith = { r1: sent };
  made.world.earlier = earlier;
  made.world.cannotKeep = cannotKeep;
  const { sents, send } = sentsOf();
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: 'chrome-extension://fillfree/dashboard.html' },
        createElement(SidePanel, {
          application: made.app,
          saving,
          handSent: sents,
          onAddResume: () => undefined,
        }),
      ),
    );
  });
  await settled();
  if (read) await expect.element(page.getByRole('heading', { name: TITLE })).toBeVisible();
  // They type on the page and send it themselves: the tab moves to the page that says it went.
  made.world.beside = { ...made.world.beside, fields: [], address: THANKS };
  await made.app.again();
  send(7, { id: 'r1', was: 'none' });
  await expect
    .element(page.getByRole('status').filter({ hasText: 'Added to your applications' }))
    .toBeVisible();
  return made;
}

const offer = () => page.getByRole('region', { name: 'Keep your answers for next time?' });

describe('the answers typed on the page, offered once it’s sent', () => {
  it('offers what was typed to the questions fillfree left, ticked, and keeps those still ticked at the press', async () => {
    const { world } = await sentFrom();

    await expect.element(offer()).toBeVisible();
    const boxes = offer().getByRole('checkbox');
    // Each box's words are its question and the answer typed to it, in the form's order.
    expect(boxes.elements().map((box) => box.closest('label')?.textContent)).toEqual([
      `${SPONSOR}No`,
      `${WHY}I crewed the harbour ferries for six summers.`,
      `${START}In two weeks`,
    ]);
    for (const box of boxes.elements()) expect(box).toBeChecked();
    // The profile's answer isn't offered: it's the profile's.
    expect(offer().getByText('Linnea Haverkamp').elements()).toHaveLength(0);
    await expect
      .element(offer().getByText('I crewed the harbour ferries for six summers.'))
      .toBeVisible();
    // Nothing is kept before they press.
    expect(world.keptAnswers).toEqual([]);

    await userEvent.click(offer().getByText(WHY));
    await offer().getByRole('button', { name: 'Keep them' }).click();

    const kept = page.getByRole('heading', { name: 'Kept for next time' });
    await expect.element(kept).toHaveFocus();
    expect(world.keptAnswers).toEqual([
      [SPONSOR, 'No'],
      [START, 'In two weeks'],
    ]);
    // Each is noted as used by the application it was sent with.
    expect(world.uses).toEqual([
      ['answer-1', 'r1'],
      ['answer-2', 'r1'],
    ]);
    const region = page.getByRole('region', { name: 'Kept for next time' });
    await expect.element(region.getByText('In two weeks')).toBeVisible();
    expect(
      region.getByText('I crewed the harbour ferries for six summers.').elements(),
    ).toHaveLength(0);
    expect(region.getByRole('button').elements()).toHaveLength(0);
  });

  it('leaves out an answer kept in the same words, and says what was kept where it changed', async () => {
    await sentFrom({
      earlier: [
        ['will you now or in the future require visa sponsorship', 'no'],
        [START, 'At once'],
      ],
    });

    await expect.element(offer()).toBeVisible();
    // Each box read out as its question, the answer typed, and what was kept before.
    expect(offer().getByRole('checkbox').elements()).toHaveLength(2);
    await expect
      .element(
        offer().getByRole('checkbox', {
          name: `${WHY} I crewed the harbour ferries for six summers.`,
        }),
      )
      .toBeChecked();
    await expect
      .element(
        offer().getByRole('checkbox', {
          name: `${START} In two weeks Last time you answered “At once”.`,
        }),
      )
      .toBeChecked();
  });

  it('asks about one answer alone without a box, and keeps it', async () => {
    const { world } = await sentFrom({ sent: SENT.slice(0, 2) });

    const one = page.getByRole('region', { name: 'Keep your answer for next time?' });
    await expect.element(one).toBeVisible();
    expect(one.getByRole('checkbox').elements()).toHaveLength(0);
    await expect
      .element(one.getByText('fillfree offers it when a form asks the same.'))
      .toBeVisible();
    await one.getByRole('button', { name: 'Keep it' }).click();

    await expect.element(page.getByRole('heading', { name: 'Kept for next time' })).toHaveFocus();
    expect(world.keptAnswers).toEqual([[SPONSOR, 'No']]);
  });

  it('keeps none with none ticked, and says to tick one, on the answers', async () => {
    const { world } = await sentFrom({ sent: SENT.slice(0, 3) });

    await userEvent.click(offer().getByText(SPONSOR));
    await userEvent.click(offer().getByText(WHY));

    await userEvent.click(offer().getByRole('button', { name: 'Keep them' }));
    const first = offer().getByRole('checkbox').first();
    await expect.element(first).toHaveAccessibleDescription(TICK_FIRST);
    await expect.element(first).toHaveFocus();
    expect(world.keptAnswers).toEqual([]);

    // Ticking one again takes the line away.
    await userEvent.click(offer().getByText(WHY));
    await expect.element(offer().getByText(TICK_FIRST)).not.toBeInTheDocument();
  });

  it('goes at “No thanks”, the keyboard to the page’s name, and isn’t offered again for that send', async () => {
    const made = await sentFrom();

    await offer().getByRole('button', { name: 'No thanks' }).click();

    await expect.element(page.getByRole('heading', { name: TITLE })).toHaveFocus();
    expect(offer().elements()).toHaveLength(0);
    await made.app.again();
    await settled();
    expect(offer().elements()).toHaveLength(0);
    expect(made.world.keptAnswers).toEqual([]);
  });

  it('isn’t offered again for that send once answered, after the panel goes to another tab and back', async () => {
    for (const answer of ['No thanks', 'Keep them'] as const) {
      const made = await sentFrom();
      await offer().getByRole('button', { name: answer }).click();
      if (answer === 'Keep them') {
        await expect
          .element(page.getByRole('heading', { name: 'Kept for next time' }))
          .toHaveFocus();
      }
      const here = made.world.beside;
      if (here.is !== 'application') throw new Error('The panel is beside the sent page.');

      // Another tab, with no form, then this one again.
      made.world.beside = { ...here, tabId: 8, title: 'Ferry timetable' };
      await made.app.again();
      await expect.element(page.getByRole('heading', { name: 'Ferry timetable' })).toBeVisible();
      made.world.beside = here;
      await made.app.again();
      await expect
        .element(page.getByRole('status').filter({ hasText: 'Added to your applications' }))
        .toBeVisible();
      await settled();

      expect(offer().elements()).toHaveLength(0);
      root?.unmount();
      root = undefined;
      document.body.replaceChildren();
    }
  });

  it('says so where they couldn’t be kept, with the buttons still there to try again', async () => {
    await sentFrom({ cannotKeep: true });

    await offer().getByRole('button', { name: 'Keep them' }).click();

    await expect
      .element(offer().getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep them. Try again.');
    const report = offer().getByRole('link', { name: 'Report it' });
    await expect.element(report).toBeVisible();
    expect(report.element().parentElement?.textContent).toBe('Code E187\u00a0· Report it');
    await expect.element(offer().getByRole('button', { name: 'Keep them' })).toBeEnabled();
  });

  it('offers nothing where the panel never read the form that was sent', async () => {
    await sentFrom({ read: false });

    await settled();
    expect(page.getByRole('region').elements()).toHaveLength(0);
  });
});
