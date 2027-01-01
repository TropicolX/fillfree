import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ProviderError } from '../../ai/errors';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { CloserRead } from '../../jobs/fit/closer-read';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { CloserReads, ReadHere } from './closer-reads';
import { CloserReadView } from './CloserReadView';

/* An AI's closer read of a made-up job, under its fit, from a stand-in for the reads. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const OFFER: Offer = {
  id: 'c1',
  ref: { kind: 'anthropic' },
  account: 'Anthropic',
  free: false,
  price: 0.0405,
};

const READ: CloserRead = {
  sentences: ['Your AIS work fits the job.', 'The night crossings suit your years on the bridge.'],
  fits: [{ words: 'You plan routes with AIS.', passage: 'Confident route planning with AIS.' }],
  needs: ['A Class 1 pilotage licence'],
};

const NOTHING_HELD: CloserRead = { sentences: [], fits: [], needs: [] };

/** A promise the test settles when it's ready to. */
function later<T>() {
  let settle!: { resolve: (value: T) => void; reject: (error: unknown) => void };
  const promise = new Promise<T>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return { promise, ...settle };
}

/** The reads, with `here` before any ask and each ask answered by the next of `answers`. */
function readsOf(here: ReadHere | undefined, answers: (() => Promise<CloserRead>)[] = []) {
  const asked: Offer[] = [];
  const reads: CloserReads = {
    of: () => Promise.resolve(here),
    ask: (_, offer) => {
      asked.push(offer);
      return answers.shift()?.() ?? Promise.reject(new Error('Asked once too often.'));
    },
  };
  return { reads, asked };
}

function show(reads: CloserReads, named?: string) {
  const host = document.createElement('div');
  host.style.width = '560px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(CloserReadView, { jobId: 'job-1', reads, named }));
  });
  return host;
}

describe('a job’s closer read', () => {
  it('says what asking does and costs, then a line while it reads, then the read', async () => {
    const answer = later<CloserRead>();
    const { reads, asked } = readsOf({ offer: OFFER }, [() => answer.promise]);
    show(reads);

    const button = page.getByRole('button', { name: 'Ask, about 4.1¢' });
    await expect.element(page.getByRole('heading', { name: 'A closer read' })).toBeVisible();
    await expect
      .element(button)
      .toHaveAccessibleDescription(
        'Your AI reads the posting and your profile and says how you fit, in its own words. ' +
          'Your Anthropic account pays for it.',
      );
    await button.click();

    const reading = page.getByRole('status');
    await expect
      .element(reading)
      .toHaveTextContent('Your AI is reading the posting and your profile.');
    await expect.element(reading).toHaveFocus();
    expect(asked).toEqual([OFFER]);

    answer.resolve(READ);
    const heading = page.getByRole('heading', { name: 'Your AI’s read' });
    await expect.element(heading).toHaveFocus();
    await expect.element(page.getByText(READ.sentences.join(' '))).toBeVisible();
    await expect
      .element(page.getByRole('listitem').filter({ hasText: 'You plan routes with AIS.' }))
      .toHaveTextContent('You plan routes with AIS.“Confident route planning with AIS.”');
    await expect
      .element(page.getByRole('heading', { name: 'What it says you’d need' }))
      .toBeVisible();
    await expect.element(page.getByText('A Class 1 pilotage licence')).toBeVisible();
    await expect
      .element(
        page.getByText(
          /^Your AI’s words, checked against the posting and your profile\. The score stays/u,
        ),
      )
      .toBeVisible();
    expect(page.getByRole('button').elements()).toHaveLength(0);
  });

  it('shows a read kept from before as it is, with nothing to press', async () => {
    show(readsOf({ kept: READ }).reads);

    const heading = page.getByRole('heading', { name: 'Your AI’s read' });
    await expect.element(heading).toBeVisible();
    await expect.element(heading).not.toHaveFocus();
    expect(page.getByRole('button').elements()).toHaveLength(0);
  });

  it('names the profile it reads where more than one is kept, and says when it’s free', async () => {
    const free: Offer = { id: 'c2', ref: { kind: 'chatgpt' }, account: 'ChatGPT', free: true };
    show(readsOf({ offer: free }).reads, 'Pilotage roles');

    await expect
      .element(page.getByRole('button', { name: 'Ask', exact: true }))
      .toHaveAccessibleDescription(
        'Your AI reads the posting and Pilotage roles and says how you fit, in its own words. ' +
          'It’s free with ChatGPT.',
      );
  });

  it('says where none of what it said held, and offers to ask again', async () => {
    const { reads, asked } = readsOf({ offer: OFFER }, [
      () => Promise.resolve(NOTHING_HELD),
      () => Promise.resolve(READ),
    ]);
    show(reads);
    await page.getByRole('button', { name: 'Ask, about 4.1¢' }).click();

    await expect
      .element(
        page.getByText(
          /^None of what your AI said could be checked against the posting and your profile, so it isn’t shown\.$/u,
        ),
      )
      .toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'A closer read' })).toHaveFocus();
    await page.getByRole('button', { name: 'Ask again, about 4.1¢' }).click();
    await expect.element(page.getByRole('heading', { name: 'Your AI’s read' })).toHaveFocus();
    expect(asked).toHaveLength(2);
  });

  it('says why it failed, with its code, and tries again where that’s the way on', async () => {
    const { reads } = readsOf({ offer: OFFER }, [
      () => Promise.reject(new ProviderError('overloaded', 'Overloaded.')),
      () => Promise.resolve(READ),
    ]);
    show(reads);
    await page.getByRole('button', { name: 'Ask, about 4.1¢' }).click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'Anthropic is busy right now. This is on Anthropic’s side. Try again in a few minutes.',
      );
    await expectReportIt('E208', 'jobs');
    const again = page.getByRole('button', { name: 'Try again, about 4.1¢' });
    await expect.element(again).toHaveFocus();
    await again.click();
    await expect.element(page.getByRole('heading', { name: 'Your AI’s read' })).toBeVisible();
  });

  it('sends a refused key to settings, and a used-up plan to its own page', async () => {
    const { reads } = readsOf({ offer: OFFER }, [
      () => Promise.reject(new ProviderError('auth', 'Invalid key.')),
    ]);
    show(reads);
    await page.getByRole('button', { name: 'Ask, about 4.1¢' }).click();

    const settings = page.getByRole('link', { name: 'Open settings' });
    await expect.element(settings).toHaveAttribute('href', '#/settings');
    await expect.element(settings).toHaveFocus();
    expect(page.getByRole('button').elements()).toHaveLength(0);

    root?.unmount();
    document.body.replaceChildren();
    const plan: Offer = { id: 'c2', ref: { kind: 'chatgpt' }, account: 'ChatGPT', free: true };
    const used = readsOf({ offer: plan }, [
      () => Promise.reject(new ProviderError('quota', 'Usage limit reached.')),
    ]);
    show(used.reads);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const usage = page.getByRole('link', { name: 'Manage usage' });
    await expect.element(usage).toHaveAttribute('href', 'https://chatgpt.com/settings/usage');
    await expect.element(usage).toHaveAttribute('target', '_blank');
  });

  it('sends nothing where what asking would be changed by the press, and says what it is now', async () => {
    const now: Offer = {
      id: 'c2',
      ref: { kind: 'openai' },
      account: 'OpenAI',
      free: false,
      price: 0.0228,
    };
    const { reads, asked } = readsOf({ offer: OFFER }, [
      () => Promise.reject(new OfferChanged(now)),
      () => Promise.resolve(READ),
    ]);
    show(reads);
    await page.getByRole('button', { name: 'Ask, about 4.1¢' }).click();

    const note = page.getByRole('status');
    await expect
      .element(note)
      .toHaveTextContent(
        'Nothing was sent: who reads it or what it costs changed since this was shown.',
      );
    await expect.element(note).toHaveFocus();
    const button = page.getByRole('button', { name: 'Ask, about 2.3¢' });
    await expect.element(button).toHaveAccessibleDescription(/Your OpenAI account pays for it\.$/u);
    await button.click();
    await expect.element(page.getByRole('heading', { name: 'Your AI’s read' })).toBeVisible();
    expect(asked).toEqual([OFFER, now]);
  });

  it('says so where no AI of theirs can read it by the press', async () => {
    show(readsOf({ offer: OFFER }, [() => Promise.reject(new OfferChanged(undefined))]).reads);
    await page.getByRole('button', { name: 'Ask, about 4.1¢' }).click();

    const note = page.getByRole('status');
    await expect
      .element(note)
      .toHaveTextContent('None of your AIs can read it now, so nothing was sent.');
    await expect.element(note).toHaveFocus();
    expect(page.getByRole('button').elements()).toHaveLength(0);
  });

  it('is nothing where no AI of theirs can read it', async () => {
    let looked = 0;
    const host = show({
      of: () => {
        looked += 1;
        return Promise.resolve(undefined);
      },
      ask: () => Promise.reject(new Error('Not asked.')),
    });
    await expect.poll(() => looked).toBe(1);
    expect(host.childElementCount).toBe(0);
  });

  it('says where the reads can’t be had, and looks again at “Try again”', async () => {
    const answers = [
      () => Promise.reject(new Error('Closed.')),
      () => Promise.resolve({ kept: READ }),
    ];
    show({
      of: () => answers.shift()?.() ?? Promise.reject(new Error('Looked twice.')),
      ask: () => Promise.reject(new Error('Not asked.')),
    });
    await expect
      .element(page.getByText('fillfree couldn’t look for your AI’s read of this job.'))
      .toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect
      .element(page.getByText('Your AIS work fits the job.', { exact: false }))
      .toBeVisible();
    expect(page.getByRole('button', { name: 'Try again' }).elements()).toEqual([]);
    // The button it was on has gone.
    await expect.element(page.getByRole('heading', { name: 'Your AI’s read' })).toHaveFocus();
  });

  it('keeps the keyboard on “Try again” while it fails, then takes it to the offer of a read', async () => {
    let fails = true;
    let looked = 0;
    show({
      of: () => {
        looked += 1;
        return fails ? Promise.reject(new Error('Closed.')) : Promise.resolve({ offer: OFFER });
      },
      ask: () => Promise.reject(new Error('Not asked.')),
    });
    const again = page.getByRole('button', { name: 'Try again' });
    await again.click();
    await expect.poll(() => looked).toBe(2);
    await expect.element(again).toHaveFocus();

    fails = false;
    await again.click();
    await expect.element(page.getByRole('heading', { name: 'A closer read' })).toHaveFocus();
  });
});
