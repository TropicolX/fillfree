import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { StoryOffer, type OfferState } from './StoryOffer';

/* "Keep this as a story?" under the card, for what a made-up deck officer typed (SPEC 4.14). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FACTS = ['I mentored two juniors on the night watch', 'We cut the boarding wait by half'];

function show(state: OfferState = 'offered') {
  const onKeep = vi.fn();
  const onDrop = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  const draw = (now: OfferState) => {
    root?.render(createElement(StoryOffer, { facts: FACTS, state: now, onKeep, onDrop }));
  };
  draw(state);
  return { onKeep, onDrop, draw };
}

const offer = () => page.getByRole('region', { name: 'Keep this as a story?' });

describe('Keep this as a story?', () => {
  it('quotes each fact as they wrote it, with one tap to keep and one to say no', async () => {
    const { onKeep, onDrop } = show();
    await expect.element(offer()).toBeVisible();
    const facts = offer().getByRole('listitem');
    await expect
      .element(facts.nth(0))
      .toHaveTextContent('“I mentored two juniors on the night watch”');
    await expect.element(facts.nth(1)).toHaveTextContent('“We cut the boarding wait by half”');
    await expect.element(offer().getByText('fillfree can use it in later answers.')).toBeVisible();
    await offer().getByRole('button', { name: 'Keep it' }).click();
    expect(onKeep).toHaveBeenCalledTimes(1);
    await offer().getByRole('button', { name: 'No thanks' }).click();
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it('says it’s kept, its heading taking the keyboard from "Keep it", and keeps the facts', async () => {
    const { draw } = show();
    await offer().getByRole('button', { name: 'Keep it' }).click();
    draw('kept');
    const kept = page.getByRole('heading', { name: 'Kept as a story' });
    await expect.element(kept).toHaveFocus();
    const region = page.getByRole('region', { name: 'Kept as a story' });
    await expect
      .element(region.getByRole('listitem').nth(1))
      .toHaveTextContent('“We cut the boarding wait by half”');
    await expect.element(region.getByRole('button')).not.toBeInTheDocument();
    await expect
      .element(region.getByText('fillfree can use it in later answers.'))
      .not.toBeInTheDocument();
  });

  it('takes no focus when it shows as kept without "Keep it" pressed here', async () => {
    // The person is on the next card's box when the offer is drawn again, kept.
    const next = document.createElement('input');
    next.setAttribute('aria-label', 'The next card’s box');
    document.body.append(next);
    await page.getByRole('textbox', { name: 'The next card’s box' }).click();
    show('kept');
    await expect.element(page.getByRole('heading', { name: 'Kept as a story' })).toBeVisible();
    // Two frames, so React's effects have run: focus not moving is the thing checked.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(document.activeElement).toBe(next);
  });

  it('keeps no second story, and takes no "No thanks", while one is kept', async () => {
    const { draw, onKeep, onDrop } = show();
    const keep = offer().getByRole('button', { name: 'Keep it' });
    await keep.click();
    draw('keeping');
    await expect.element(offer()).toHaveAttribute('aria-busy', 'true');
    const keeping = offer().getByRole('button', { name: 'Keeping it' });
    await expect.element(keeping).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await keeping.click({ force: true });
    expect(onKeep).toHaveBeenCalledTimes(1);
    const no = offer().getByRole('button', { name: 'No thanks' });
    await expect.element(no).toBeDisabled();
    await no.click({ force: true });
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('says a keep that failed, with its code and both buttons still there to try again', async () => {
    const { draw, onKeep } = show();
    await offer().getByRole('button', { name: 'Keep it' }).click();
    draw('keeping');
    draw('failed');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep it. Try again.');
    await expectReportIt('E106', 'form');
    await expect.element(offer().getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onKeep).toHaveBeenCalledTimes(2);
    await expect.element(offer().getByRole('button', { name: 'No thanks' })).toBeVisible();
  });
});
