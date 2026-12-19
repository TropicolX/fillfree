import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import type { Why } from '../../tracker/record';
import { SidePanel } from '../SidePanel';
import type { Application, Seen } from './application';
import type { Saved, SavedJob, Saving } from './saving';

/* What drew them to a made-up job, asked in the side panel as it's saved on LinkedIn. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const JOB_PAGE = 'https://www.linkedin.com/jobs/view/4100000000/';
const OTHER_JOB = 'https://www.linkedin.com/jobs/view/4100000001/';

const SAVED: SavedJob = {
  id: 'a1',
  title: 'Second Officer',
  company: 'Brightwater Ports',
  place: 'Rotterdam, Netherlands',
  stage: 'saved',
};

/** A stand-in for the panel's side of the page, seeing what it's given until told otherwise. */
function beside(first: Seen) {
  let seen = first;
  const listeners = new Set<() => void>();
  const application = {
    seen: () => seen,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => () => undefined,
    stop: () => undefined,
    readHere: () => Promise.resolve(),
  } as unknown as Application;
  const see = (next: Seen) => {
    flushSync(() => {
      seen = next;
      for (const listener of listeners) listener();
    });
  };
  return { application, see };
}

/**
 * A stand-in for saving: each save answered with the job, and what drew them, as it's kept: each
 * try answered with `keeps`, or once it settles, where it's a promise.
 */
function savingOf(keeps: boolean | Promise<boolean> = true) {
  const whys: [string, Why | undefined][] = [];
  const saving: Saving = {
    keptAt: () => Promise.resolve(undefined),
    whyAt: () => Promise.resolve(undefined),
    save: () => Promise.resolve<Saved>({ is: 'saved', job: SAVED }),
    keepWhy: (id, why) => {
      whys.push([id, why]);
      return Promise.resolve(keeps);
    },
  };
  return { saving, whys };
}

const draw = (application: Application, saving: Saving) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: 'chrome-extension://fillfree/dashboard.html' },
        createElement(SidePanel, { application, saving, onAddResume: () => undefined }),
      ),
    );
  });
};

/** The panel on LinkedIn with a job just saved. */
async function saved(saving: Saving) {
  const { application, see } = beside({ is: 'ask', tabId: 7, page: JOB_PAGE });
  draw(application, saving);
  await page.getByRole('button', { name: 'Save this job' }).click();
  await expect.element(page.getByRole('region', { name: 'Second Officer' })).toBeVisible();
  return { see };
}

/** The light theme's `--attention`, a form's question card's ground. */
const ATTENTION = 'rgb(255, 248, 214)';
/** The light theme's `--primary` and `--panel`: a primary button's fill, and a secondary's. */
const PRIMARY = 'rgb(43, 59, 255)';
const PANEL = 'rgb(255, 255, 255)';

const chip = (words: string) => page.getByRole('button', { name: words, exact: true });
const line = () => page.getByRole('textbox', { name: 'In your own words (optional)' });
const done = () => page.getByRole('button', { name: 'Done' });
const skip = () => page.getByRole('button', { name: 'Skip' });
const kept = () => page.getByRole('status').filter({ hasText: 'In your applications' });

describe('what drew them to a job, asked as it’s saved', () => {
  it('asks it under the job saved, and keeps it as they tap, the pay with it', async () => {
    const { saving, whys } = savingOf();
    await saved(saving);

    const drew = page.getByRole('toolbar', { name: 'What drew you to it?' });
    expect(
      drew
        .getByRole('button')
        .elements()
        .map((button) => button.textContent),
    ).toEqual([
      'The product',
      'The mission',
      'The people',
      'Growth',
      'The tools',
      'Remote',
      'I use it',
      'The pay',
    ]);
    await expect
      .element(drew)
      .toHaveAccessibleDescription(
        'For when the job’s form asks why you want it. The pay stays out of your answer.',
      );

    // Two taps inside the moment it waits after a tap. A click driven from outside the page can take
    // longer than that moment on a slow machine, so these are the element's own, the second once the
    // first shows as pressed.
    (chip('The mission').element() as HTMLElement).click();
    await expect.element(chip('The mission')).toHaveAttribute('aria-pressed', 'true');
    (chip('The pay').element() as HTMLElement).click();

    // Kept a moment after the last tap, before "Done".
    await expect
      .poll(() => whys.at(-1))
      .toEqual(['a1', { drew: ['The mission', 'The pay'], line: '' }]);
    expect(whys).toHaveLength(1);
    await expect.element(done()).toBeVisible();
  });

  it('says the job is saved with the way to it beside it, and asks in a card why it’s asked before the chips', async () => {
    const { saving } = savingOf();
    await saved(saving);

    // "Open it" on the saved line, as a job kept already has it, not stranded under the job.
    const line = page.getByRole('status').filter({ hasText: 'Saved to your applications.' });
    const middle = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return (top + bottom) / 2;
    };
    const open = page.getByRole('link', { name: 'Open it' }).element();
    expect(Math.abs(middle(open) - middle(line.element()))).toBeLessThan(2);

    // The question heads a card of its own, why it's asked under it and before the chips, the pay's
    // note after them.
    const asked = page.getByRole('heading', { level: 3, name: 'What drew you to it?' }).element();
    const drew = page.getByRole('toolbar', { name: 'What drew you to it?' }).element();
    const reason = page.getByText('For when the job’s form asks why you want it.').element();
    const pay = page.getByText('The pay stays out of your answer.').element();
    const after = (one: Element, other: Element) =>
      Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([after(asked, reason), after(reason, drew), after(drew, pay)]).toEqual([
      true,
      true,
      true,
    ]);
    const card = asked.parentElement?.parentElement;
    expect(card?.contains(skip().element())).toBe(true);
    // On the attention ground, as a form's question card is.
    expect(card && getComputedStyle(card).backgroundColor).toBe(ATTENTION);
  });

  it('keeps the line written just before “Done”, and puts the panel back', async () => {
    const { saving, whys } = savingOf();
    await saved(saving);

    await chip('Remote').click();
    await line().fill('  I crossed on their night boat every summer. ');
    await done().click();

    await expect.element(kept()).toBeVisible();
    expect(whys.at(-1)).toEqual([
      'a1',
      { drew: ['Remote'], line: 'I crossed on their night boat every summer.' },
    ]);
  });

  it('says “Skip” while nothing’s said, and “Done”, filled, once something is, one size either way', async () => {
    const { saving } = savingOf();
    await saved(saving);
    const look = (button: Element) => {
      const { left, height } = button.getBoundingClientRect();
      const { backgroundColor: fill, paddingLeft: side } = getComputedStyle(button);
      return { left, height, side, fill };
    };

    const skipped = look(skip().element());
    expect(skipped.fill).toBe(PANEL);

    await chip('Growth').click();
    const tapped = look(done().element());
    expect(tapped).toEqual({ ...skipped, fill: PRIMARY });
    await expect.element(skip()).not.toBeInTheDocument();

    // Untapped, nothing's said again.
    await chip('Growth').click();
    expect(look(skip().element())).toEqual(skipped);

    // Words alone count, and spaces alone don't.
    await line().fill('   ');
    await expect.element(skip()).toBeVisible();
    await line().fill('Their charts are hand-drawn.');
    expect(look(done().element())).toEqual(tapped);
  });

  it('keeps nothing where they skip it', async () => {
    const { saving, whys } = savingOf();
    await saved(saving);

    await skip().click();

    await expect.element(kept()).toBeVisible();
    expect(whys).toEqual([]);
  });

  it('takes it off where they untap it all, so the question asks it', async () => {
    const { saving, whys } = savingOf();
    await saved(saving);
    await chip('The tools').click();
    await expect.poll(() => whys.length).toBe(1);

    await chip('The tools').click();

    await expect.poll(() => whys.at(-1)).toEqual(['a1', undefined]);
  });

  it('keeps what they said where another job opens before “Done”', async () => {
    const { saving, whys } = savingOf();
    const { see } = await saved(saving);

    await line().fill('A friend crews there.');
    see({ is: 'ask', tabId: 7, page: OTHER_JOB });

    await expect.element(page.getByRole('button', { name: 'Save this job' })).toBeVisible();
    expect(whys).toEqual([['a1', { drew: [], line: 'A friend crews there.' }]]);
  });

  it('says it wasn’t kept, with its code, and lets “Done” go on without it', async () => {
    // No try to keep it is answered until "Done" is pressed: the one a moment after the tap could
    // otherwise fail first on a slow machine, and "Done" would go on at once, as it's said already.
    let answer: (ok: boolean) => void = () => undefined;
    const { saving } = savingOf(
      new Promise<boolean>((resolve) => {
        answer = resolve;
      }),
    );
    await saved(saving);
    await chip('The people').click();

    await done().click();
    answer(false);

    const failed = page.getByRole('alert');
    await expect
      .element(failed)
      .toHaveTextContent(
        'fillfree couldn’t keep what drew you to it. Its form will ask you again.',
      );
    await expect.element(page.getByText(/E165/)).toBeVisible();
    await expect.element(page.getByRole('region', { name: 'Second Officer' })).toBeVisible();

    await done().click();

    await expect.element(kept()).toBeVisible();
  });

  it('can be answered with the keyboard alone', async () => {
    const { saving, whys } = savingOf();
    await saved(saving);
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(chip('The product')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}{ArrowRight}{Enter}');
    await userEvent.tab();
    await userEvent.keyboard('The ferries');
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    await expect.element(kept()).toBeVisible();
    expect(whys.at(-1)).toEqual(['a1', { drew: ['The people'], line: 'The ferries' }]);
  });
});
