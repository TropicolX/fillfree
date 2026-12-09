import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { wheresFrom } from './story';
import { StoryCard } from './StoryCard';

/*
 * SPEC 4.14's nudges, in code: each brought up from a fixture story on a card that has an AI, and
 * not one request made of it to bring them up.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A story card with an AI that counts each request made of it, and never answers one. */
function withAnAi(question: string) {
  const asked: string[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(StoryCard, {
        question,
        sparks: ['One', 'Two', 'Three'],
        wheres: wheresFrom(undefined),
        onKeep: () => undefined,
        onClose: () => undefined,
        hear: (words) => {
          asked.push(words);
          return new Promise<readonly string[]>(() => undefined);
        },
      }),
    );
  });
  return asked;
}

/** Skips to what happened, and tells it. */
async function tell(story: string) {
  await userEvent.click(page.getByRole('button', { name: 'Skip' }));
  await userEvent.click(page.getByRole('button', { name: 'Skip' }));
  await userEvent.fill(
    page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
    story,
  );
  await userEvent.click(page.getByRole('button', { name: 'Next' }));
}

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';

describe('the story card’s nudges, in code', () => {
  it('asks “what was your part?” of a story with no “I” in it, asking no model', async () => {
    const asked = withAnAi(DISAGREED);

    await tell('The rota was short in the busy season and the crossings were at risk.');

    await expect.element(page.getByLabelText('What was your part?')).toBeVisible();
    expect(asked).toEqual([]);
  });

  it('asks “how did it end?” of a story with no ending, asking no model', async () => {
    const asked = withAnAi(DISAGREED);

    await tell('I rewrote the rota for the busy season.');

    await expect.element(page.getByText('How did it end?')).toBeVisible();
    expect(asked).toEqual([]);
  });

  it('tells a failure story it’s fine if it went wrong, asking no model', async () => {
    const asked = withAnAi('Tell us about a time you failed.');
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    await expect
      .element(page.getByText('It’s fine if it went wrong. How you handled it is the point.'))
      .toBeVisible();
    expect(asked).toEqual([]);
  });
});
