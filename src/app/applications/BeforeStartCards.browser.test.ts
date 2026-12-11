import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Standing } from '../../bank/standing';
import { QueueItem } from '../../queue/item';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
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

/** The step over the cards given, each gone once saved; what's saved is kept in `saved`. */
function show(cards: readonly CardAsked[]) {
  const saved: Standing[] = [];
  const asking: StartAsking = {
    asks: () =>
      Promise.resolve({
        cards: cards.filter(({ topic }) => !saved.some((each) => each.topic === topic)),
        asked: [],
        pieces: [],
        captures: [],
      }),
    save: (standing) => {
      saved.push(standing);
      return Promise.resolve();
    },
    keep: () => Promise.resolve(),
    settle: () => Promise.resolve(),
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(BeforeStart, { waiting: QUEUE, asking }),
      ),
    );
  });
  return { saved, step: page.getByRole('region', { name: /^Before fillfree starts/ }) };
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
