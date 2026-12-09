import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { field, panel, TITLE, settled } from './application-world';

/* "Keep this as a story?" in the side panel, beside a made-up employer's form (SPEC 4.14). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const LAST = 'What did you do on your last ship?';
const MORE = 'What else should we know?';
const FACT = 'I mentored two juniors on the night watch';

/** The side panel beside a form with two questions for the person, run. */
async function besideAForm() {
  const made = panel([
    field('e1', 'First name'),
    field('e5', LAST, { kind: 'longText' }),
    field('e6', MORE, { kind: 'longText' }),
  ]);
  // Each answer is kept in the bank as it goes in, as the real bank's is.
  made.world.answersInBank = true;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  return made;
}

/** Types an answer into the card and puts it in. */
async function answer(question: string, words: string) {
  await userEvent.fill(page.getByRole('textbox', { name: question }), words);
  await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
}

const offer = () => page.getByRole('region', { name: 'Keep this as a story?' });

describe('"Keep this as a story?" in the side panel', () => {
  it('offers a new fact under the next card, and keeps one story of it with one tap', async () => {
    const { world } = await besideAForm();

    await answer(LAST, `I like the sea. ${FACT}.`);

    await expect.element(offer().getByRole('listitem')).toHaveTextContent(`“${FACT}”`);
    // Under the card that came next, which still has the keyboard.
    const next = page.getByRole('heading', { level: 2, name: MORE });
    await expect.element(next).toHaveFocus();
    const after = next.element().compareDocumentPosition(offer().element());
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await offer().getByRole('button', { name: 'Keep it' }).click();

    await expect.element(page.getByRole('heading', { name: 'Kept as a story' })).toHaveFocus();
    expect(world.stories.map(([story]) => story.facts)).toEqual([
      [{ id: 'fact-1', text: FACT, confirmed: true }],
    ]);
  });

  it('closes on "No thanks", and the page’s name takes the keyboard', async () => {
    const { world } = await besideAForm();
    await answer(LAST, `${FACT}.`);

    await offer().getByRole('button', { name: 'No thanks' }).click();

    await expect.element(offer()).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { level: 1, name: TITLE })).toHaveFocus();
    expect(world.stories).toEqual([]);
  });
});
