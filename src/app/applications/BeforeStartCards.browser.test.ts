import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Standing } from '../../bank/standing';
import { QueueItem } from '../../queue/item';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink } from '../../lib/logger';
import { BeforeStart, type StartAsking } from './BeforeStart';
import type { CardAsked } from './start-questions';

/*
 * The "answer once" cards asked before a made-up queue starts (DESIGN 7): ethnicity on its groups
 * to tick, as onboarding asks it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const QUEUE = [
  QueueItem.parse({
    id: '1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://job-boards.greenhouse.io/northwind/jobs/1',
    title: 'Fleet Planner',
  }),
];

/**
 * The step over the cards given, each gone once saved; what's saved is kept in `saved`. Reading
 * what's asked, and saving an answer, fail for as long as `fails` says so; `again` draws it over
 * the queue read again.
 */
function show(cards: readonly CardAsked[], fails: { asks?: boolean; save?: boolean } = {}) {
  const saved: Standing[] = [];
  let asked = cards;
  const asking: StartAsking = {
    asks: () =>
      fails.asks === true
        ? Promise.reject(new Error('The store can’t be read.'))
        : Promise.resolve({
            cards: asked.filter(({ topic }) => !saved.some((each) => each.topic === topic)),
            asked: [],
            pieces: [],
            captures: [],
          }),
    save: (standing) => {
      if (fails.save === true) return Promise.reject(new Error('The disk is full.'));
      saved.push(standing);
      return Promise.resolve();
    },
    keep: () => Promise.resolve(),
    settle: () => Promise.resolve(),
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const draw = () => {
    flushSync(() => {
      root?.render(
        createElement(
          ShownAt.Provider,
          { value: { step: 'applications' } },
          createElement(BeforeStart, { waiting: [...QUEUE], asking }),
        ),
      );
    });
  };
  draw();
  return {
    saved,
    step: page.getByRole('region', { name: /^Before fillfree starts/ }),
    again: (now: readonly CardAsked[] = asked) => {
      asked = now;
      draw();
    },
  };
}

describe('the "answer once" cards asked before a queue starts', () => {
  it('asks ethnicity as groups to tick under the step’s heading, and saves them with “Save”', async () => {
    const { saved, step } = show([{ topic: 'ethnicity', from: ['1'] }]);
    const asked = step.getByRole('heading', { level: 4, name: 'Which of these describe you?' });
    await expect.element(asked).toBeVisible();

    const groups = step.getByRole('group', { name: 'Which of these describe you?' });
    await groups.getByRole('button', { name: 'Asian' }).click();
    await userEvent.keyboard('7');
    await step.getByRole('button', { name: 'Save', exact: true }).click();

    await expect
      .poll(() => saved)
      .toEqual([{ topic: 'ethnicity', choice: 'groups', groups: ['asian', 'white'] }]);
    await expect.element(asked).not.toBeInTheDocument();
  });
});

describe('what fails before a queue starts', () => {
  const restoreLog = setLogSink(() => undefined);
  afterAll(restoreLog);

  it('says it couldn’t read what the forms ask, until it can', async () => {
    const fails = { asks: true };
    const { again } = show([], fails);
    const unread = page.getByText(
      'fillfree couldn’t read what these forms ask you. You can still start, and it asks as it goes.',
    );
    await expect.element(unread).toBeVisible();
    await expectReportIt('E712', 'applications');

    fails.asks = false;
    again();
    await expect.element(unread).not.toBeInTheDocument();
  });

  it('keeps an answer that didn’t save as they picked it, and saves it again with “Try again”', async () => {
    const fails = { save: true };
    const { saved, step } = show([{ topic: 'moving', from: ['1'] }], fails);
    const yes = step.getByRole('button', { name: 'Open to it', exact: true });
    await yes.click();

    await expect.element(step.getByRole('alert')).toHaveTextContent('Not saved.');
    await expectReportIt('E711', 'applications');
    await expect.element(yes).toBeVisible();
    expect(saved).toEqual([]);

    fails.save = false;
    await step.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => saved.map(({ topic }) => topic)).toEqual(['moving']);
    await expect.element(step).not.toBeInTheDocument();
  });

  it('says it of the card it’s about alone', async () => {
    const { step, again } = show([{ topic: 'moving', from: ['1'] }], { save: true });
    await step.getByRole('button', { name: 'Open to it', exact: true }).click();
    await expect.element(step.getByRole('alert')).toBeVisible();

    // Answered elsewhere meanwhile, and another asks in its place.
    again([{ topic: 'ethnicity', from: ['1'] }]);
    await expect
      .element(step.getByRole('heading', { level: 4, name: 'Which of these describe you?' }))
      .toBeVisible();
    expect(step.getByRole('alert').elements()).toEqual([]);
  });
});
