import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { pressInRow, seen, tapped } from '../../ui/components/row-ways.fixture';
import type { Added } from '../../feed/add-employer';
import type { Employer } from '../../feed/employer-board';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Toasts } from '../../ui/components/Toast';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import { JobFeed } from './JobFeed';

/* Settings' "Job feed" on its own, over made-up employers and a stand-in for the boards. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NORTHWIND: Employer = { board: 'greenhouse', name: 'northwind', company: 'Northwind' };
const PIKE: Employer = { board: 'lever', name: 'pike-and-harrow', company: 'Pike And Harrow' };
const KELPLINE: Employer = { board: 'ashby', name: 'kelpline', company: 'Kelpline' };
const TIDEWATER: Employer = { board: 'lever', name: 'tidewater', company: 'Tidewater' };

/** The section over these employers, with each list it kept, and boards that answer as said. */
function show(
  employers: readonly Employer[] | Error,
  {
    at = (): Promise<Added> => Promise.resolve({ is: 'not-a-board' }),
    failing = false,
    opened,
    reading,
  }: {
    at?: (address: string) => Promise<Added>;
    /** Whether a change doesn't save, or how many do before the rest don't. */
    failing?: boolean | number;
    /** Whether the page was opened for it, below the fold, as under Settings' other sections. */
    opened?: boolean;
    /** The read, held till the test lets it land. */
    reading?: Promise<readonly Employer[]>;
  } = {},
) {
  const kept: (readonly Employer[])[] = [];
  let stored: readonly Employer[] = employers instanceof Error ? [] : employers;
  const host = document.createElement('div');
  if (opened !== undefined) {
    const above = document.createElement('div');
    above.style.height = '3000px';
    document.body.append(above);
  }
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(
        Fragment,
        null,
        createElement(JobFeed, {
          read: () =>
            reading ??
            (employers instanceof Error ? Promise.reject(employers) : Promise.resolve(stored)),
          keep: (list) => {
            kept.push(list);
            if (failing === true || (failing !== false && kept.length > failing)) {
              return Promise.reject(new Error('Database closed.'));
            }
            stored = list;
            return Promise.resolve();
          },
          employerAt: at,
          ...(opened !== undefined && { opened }),
        }),
        createElement(Toasts),
      ),
    );
  });
  return {
    kept,
    /** Keeps a list from another of fillfree's tabs. */
    elsewhere: (list: readonly Employer[]) => {
      stored = list;
    },
  };
}

const listed = () =>
  page.getByRole('list', { name: 'Employers in your feed' }).getByRole('listitem');
const field = () => page.getByRole('textbox', { name: 'Add an employer' });

describe('settings’ “Job feed”', () => {
  it('lists the employers the feed reads, newest first, each on its board, and takes one off at its press', async () => {
    const { kept } = show([NORTHWIND, PIKE]);

    await expect.element(listed()).toHaveLength(2);
    await expect.element(listed().nth(0)).toHaveTextContent('Pike And Harrow · LeverRemove');
    await expect.element(listed().nth(1)).toHaveTextContent('Northwind · GreenhouseRemove');
    // Five or fewer, so nothing to show all of.
    expect(page.getByRole('button', { name: /^Show all/ }).query()).toBeNull();
    await pressInRow(page.getByRole('button', { name: 'Remove Northwind' }));

    await expect.element(listed()).toHaveLength(1);
    expect(kept).toEqual([[PIKE]]);
  });

  it('shows a row’s “Remove” only while the pointer or the keyboard is on it, and takes no press unseen', async () => {
    show([NORTHWIND, PIKE]);
    const remove = page.getByRole('button', { name: 'Remove Northwind' });
    await expect.element(listed()).toHaveLength(2);

    await userEvent.hover(field());
    await expect.poll(() => seen(remove.element())).toBe(0);
    // A tap there, as on a touch screen that has a pointer too, doesn't remove what can't be seen.
    expect(remove.element().contains(tapped(remove.element()))).toBe(false);
    await userEvent.hover(listed().filter({ hasText: 'Northwind' }));
    await expect.poll(() => seen(remove.element())).toBe(1);
    expect(remove.element().contains(tapped(remove.element()))).toBe(true);
    await userEvent.hover(field());
    await expect.poll(() => seen(remove.element())).toBe(0);
    remove.element().focus();
    await expect.poll(() => seen(remove.element())).toBe(1);
  });

  it('adds an employer from its jobs page, and says why where it can’t', async () => {
    const answers: Record<string, Added> = {
      'jobs.lever.co/tidewater': {
        is: 'employer',
        employer: TIDEWATER,
        open: 14,
      },
      'northwind.example/careers': { is: 'not-a-board' },
      'jobs.ashbyhq.com/nobody': { is: 'no-answer' },
      'job-boards.greenhouse.io/northwind': { is: 'employer', employer: NORTHWIND, open: 3 },
    };
    const { kept } = show([NORTHWIND], {
      at: (address) => Promise.resolve(answers[address] ?? { is: 'not-a-board' }),
    });
    const add = async (address: string) => {
      await userEvent.fill(field(), address);
      await userEvent.click(page.getByRole('button', { name: 'Add' }));
    };

    await add('northwind.example/careers');
    await expect
      .element(field())
      .toHaveAccessibleDescription(
        'That isn’t a jobs page on Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor or Personio.',
      );
    await add('jobs.ashbyhq.com/nobody');
    await expect
      .element(field())
      .toHaveAccessibleDescription(
        'No jobs board answered at that address. Check it, then try again.',
      );
    await add('job-boards.greenhouse.io/northwind');
    await expect
      .element(field())
      .toHaveAccessibleDescription('That employer’s already in your feed.');
    expect(kept).toEqual([]);

    await add('jobs.lever.co/tidewater');
    await expect.element(listed()).toHaveLength(2);
    await expect.element(listed().first()).toHaveTextContent('Tidewater · LeverRemove');
    await expect.element(field()).toHaveValue('');
    expect(kept).toEqual([[NORTHWIND, TIDEWATER]]);
    // It says what comes of it, the focus in the field for the next one, till they type that.
    const said = page.getByRole('status');
    await expect
      .element(said)
      .toHaveTextContent('Tidewater added. Its 14 open jobs are coming into your feed.');
    await expect.element(field()).toHaveFocus();
    await userEvent.fill(field(), 'jobs.ashbyhq.com');
    await expect.element(said).toHaveTextContent('');
  });

  it('looks at the same address again, as where its board was down', async () => {
    const asked: PromiseWithResolvers<Added>[] = [];
    const { kept } = show([], {
      at: () => {
        const answer = Promise.withResolvers<Added>();
        asked.push(answer);
        return answer.promise;
      },
    });
    const add = async (answer: Added) => {
      await userEvent.click(page.getByRole('button', { name: 'Add' }));
      // Nothing's wrong with it while it's being asked.
      await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
      asked.at(-1)?.resolve(answer);
    };
    await userEvent.fill(field(), 'jobs.lever.co/tidewater');
    for (const tries of [1, 2]) {
      await add({ is: 'no-answer' });
      await expect.element(page.getByRole('alert')).toBeVisible();
      await expect.element(field()).toHaveAttribute('aria-invalid', 'true');
      expect(asked).toHaveLength(tries);
    }

    await add({ is: 'employer', employer: TIDEWATER, open: 14 });

    await expect.element(listed()).toHaveLength(1);
    expect(kept).toEqual([[TIDEWATER]]);
  });

  it('knows one it has by an address with other capitals, on a board that takes any', async () => {
    const TIDE: Employer = { board: 'lever', name: 'tide', company: 'Tide' };
    const answers: Record<string, Employer> = {
      'job-boards.greenhouse.io/Northwind': { ...NORTHWIND, name: 'Northwind' },
      'jobs.lever.co/Tide': { ...TIDE, name: 'Tide' },
    };
    const { kept } = show([NORTHWIND, TIDE], {
      at: (address) => {
        const employer = answers[address];
        return Promise.resolve(
          employer === undefined ? { is: 'no-answer' } : { is: 'employer', employer, open: 3 },
        );
      },
    });
    await userEvent.fill(field(), 'job-boards.greenhouse.io/Northwind');
    await userEvent.click(page.getByRole('button', { name: 'Add' }));
    await expect
      .element(field())
      .toHaveAccessibleDescription('That employer’s already in your feed.');
    expect(kept).toEqual([]);
    // On Lever that’s another’s.
    await userEvent.fill(field(), 'jobs.lever.co/Tide');
    await userEvent.click(page.getByRole('button', { name: 'Add' }));
    await expect.element(listed()).toHaveLength(3);
  });

  it.each([
    [1, 'Tidewater added. Its one open job is coming into your feed.'],
    [0, 'Tidewater added. It has no jobs open right now.'],
  ])('says so where one added has %i jobs open', async (open, words) => {
    show([NORTHWIND], { at: () => Promise.resolve({ is: 'employer', employer: TIDEWATER, open }) });
    await userEvent.fill(field(), 'jobs.lever.co/tidewater');
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('status')).toHaveTextContent(words);
  });

  it('reads out why one can’t be added, as the focus stays in the field', async () => {
    show([NORTHWIND]);
    await userEvent.fill(field(), 'northwind.example/careers');
    await userEvent.click(page.getByRole('button', { name: 'Add' }));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'That isn’t a jobs page on Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor or Personio.',
      );
    await expect.element(field()).toHaveFocus();
  });

  it('says what goes in the field where “Add” is pressed with nothing in it, and puts them there', async () => {
    show([NORTHWIND]);
    await userEvent.click(page.getByRole('button', { name: 'Add' }));

    await expect.element(field()).toHaveFocus();
    await expect
      .element(field())
      .toHaveAccessibleDescription('Paste the address of their jobs page.');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Paste the address of their jobs page.');

    await userEvent.type(field(), 'https');
    expect(page.getByRole('alert').elements()).toEqual([]);
  });

  it('puts one removed back in its place at “Undo”, the focus on its “Remove”', async () => {
    const { kept } = show([NORTHWIND, PIKE, KELPLINE]);
    await pressInRow(page.getByRole('button', { name: 'Remove Pike And Harrow' }));
    await expect.element(page.getByText('Pike And Harrow removed from your feed.')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(listed()).toHaveLength(3);
    await expect.element(listed().nth(1)).toHaveTextContent('Pike And Harrow · LeverRemove');
    await expect
      .element(page.getByRole('button', { name: 'Remove Pike And Harrow' }))
      .toHaveFocus();
    expect(kept.at(-1)).toEqual([NORTHWIND, PIKE, KELPLINE]);
  });

  it('puts one back in the list as it’s kept by then, as changed in another tab', async () => {
    const { kept, elsewhere } = show([NORTHWIND, PIKE]);
    await pressInRow(page.getByRole('button', { name: 'Remove Northwind' }));
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect.element(undo).toBeVisible();
    elsewhere([PIKE, TIDEWATER]);
    await userEvent.click(undo);

    await expect.element(listed()).toHaveLength(3);
    expect(kept.at(-1)).toEqual([NORTHWIND, PIKE, TIDEWATER]);
  });

  it('says nothing is undone where they’ve added it again meanwhile, in another tab', async () => {
    const { kept, elsewhere } = show([NORTHWIND, PIKE]);
    await pressInRow(page.getByRole('button', { name: 'Remove Northwind' }));
    await expect.element(page.getByText('Northwind removed from your feed.')).toBeVisible();
    const saves = kept.length;
    elsewhere([PIKE, NORTHWIND]);

    expect(await saidOnceUndone()).toBe('');
    expect(kept).toHaveLength(saves);
  });

  it('says so where “Undo” doesn’t save, and offers it again', async () => {
    const { kept } = show([NORTHWIND, PIKE], { failing: 1 });
    await pressInRow(page.getByRole('button', { name: 'Remove Northwind' }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect.element(page.getByText(/^That didn’t save\. Try again\./)).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect.element(listed()).toHaveLength(1);
    expect(kept).toHaveLength(2);
  });

  it('moves the focus to the row that takes a removed one’s place, then the last, then the title', async () => {
    show([NORTHWIND, PIKE, KELPLINE]);
    const remove = (name: string) => page.getByRole('button', { name: `Remove ${name}` });
    await pressInRow(remove('Pike And Harrow'));
    await expect.element(remove('Northwind')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(remove('Kelpline')).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByText('No employers yet.')).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Job feed' })).toHaveFocus();
  });

  it('shows the newest five, and the rest at “Show all”, which folds them again', async () => {
    const many = Array.from({ length: 16 }, (_, at): Employer => ({
      board: 'greenhouse',
      name: `harbour-${String(at + 1)}`,
      company: `Harbour ${String(at + 1)}`,
    }));
    const { kept } = show(many, {
      at: () =>
        Promise.resolve({
          is: 'employer',
          employer: KELPLINE,
          open: 2,
        }),
    });
    const names = () =>
      listed()
        .elements()
        .map((row) => row.querySelector('span')?.firstChild?.textContent);
    await expect.element(listed()).toHaveLength(5);
    expect(names()).toEqual(['Harbour 16', 'Harbour 15', 'Harbour 14', 'Harbour 13', 'Harbour 12']);

    const more = page.getByRole('button', { name: 'Show all 16' });
    await expect.element(more).toHaveAttribute('aria-expanded', 'false');
    expect(more.element().getAttribute('aria-controls')).toBe(
      page.getByRole('list', { name: 'Employers in your feed' }).element().id,
    );
    // Under the list, before the field to add one.
    const list = page.getByRole('list', { name: 'Employers in your feed' }).element();
    expect(more.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      list.getBoundingClientRect().bottom,
    );
    expect(more.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      field().element().getBoundingClientRect().top,
    );

    await more.click();
    await expect.element(listed()).toHaveLength(16);
    const fewer = page.getByRole('button', { name: 'Show fewer' });
    await expect.element(fewer).toHaveFocus();
    await expect.element(fewer).toHaveAttribute('aria-expanded', 'true');
    await fewer.click();
    await expect.element(listed()).toHaveLength(5);

    // One just added leads, so it shows folded, and the count takes it in.
    await userEvent.fill(field(), 'jobs.ashbyhq.com/kelpline');
    await userEvent.click(page.getByRole('button', { name: 'Add' }));
    await expect.element(listed().first()).toHaveTextContent('Kelpline · AshbyRemove');
    await expect.element(listed()).toHaveLength(5);
    await expect.element(page.getByRole('button', { name: 'Show all 17' })).toBeVisible();
    expect(kept.at(-1)?.at(-1)?.name).toBe('kelpline');
  });

  it('has no “Show all” once five or fewer are left', async () => {
    show([
      NORTHWIND,
      PIKE,
      { board: 'lever', name: 'tidewater', company: 'Tidewater' },
      { board: 'ashby', name: 'kelpline', company: 'Kelpline' },
      { board: 'workable', name: 'saltmarsh', company: 'Saltmarsh' },
      { board: 'greenhouse', name: 'quayside', company: 'Quayside' },
    ]);
    await expect.element(page.getByRole('button', { name: 'Show all 6' })).toBeVisible();
    await pressInRow(page.getByRole('button', { name: 'Remove Quayside' }));
    await expect.element(listed()).toHaveLength(5);
    await expect.element(page.getByRole('button', { name: /^Show/ })).not.toBeInTheDocument();
  });

  it('keeps a remove, and what’s typed, made while an add waits on its board', async () => {
    const answered = Promise.withResolvers<Added>();
    const { kept } = show([NORTHWIND, PIKE], { at: () => answered.promise });

    await userEvent.fill(field(), 'jobs.lever.co/tidewater');
    await userEvent.click(page.getByRole('button', { name: 'Add' }));
    await pressInRow(page.getByRole('button', { name: 'Remove Northwind' }));
    await userEvent.fill(field(), 'jobs.lever.co/kelpline');
    answered.resolve({ is: 'employer', employer: TIDEWATER, open: 2 });

    await expect.element(listed()).toHaveLength(2);
    expect(kept).toEqual([[PIKE], [PIKE, TIDEWATER]]);
    await expect.element(field()).toHaveValue('jobs.lever.co/kelpline');
  });

  it('puts the list back and says so where a change doesn’t save', async () => {
    show([NORTHWIND, PIKE], { failing: true });
    await pressInRow(page.getByRole('button', { name: 'Remove Pike And Harrow' }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    await expect.element(listed()).toHaveLength(2);
  });

  it('comes into view, its title focused, once read, where the page opened for it', async () => {
    let read: (kept: readonly Employer[]) => void = () => undefined;
    const reading = new Promise<readonly Employer[]>((resolve) => {
      read = resolve;
    });
    show([NORTHWIND], { opened: true, reading });
    const title = page.getByRole('heading', { name: 'Job feed' });
    await expect.element(title).toBeInTheDocument();
    scrollTo(0, 0);
    expect(title.element().getBoundingClientRect().top).toBeGreaterThan(innerHeight);
    expect(document.activeElement).toBe(document.body);
    read([NORTHWIND]);

    await expect.element(title).toHaveFocus();
    const top = title.element().getBoundingClientRect().top;
    expect(top >= 0 && top < innerHeight).toBe(true);
  });

  it('leaves the focus and the page where they are where it wasn’t opened for', async () => {
    scrollTo(0, 0);
    show([NORTHWIND], { opened: false });

    await expect.element(listed()).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
    expect(scrollY).toBe(0);
  });

  it('says so where there are none, or the list can’t be read', async () => {
    show([]);
    await expect.element(page.getByText('No employers yet.')).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show(new Error('Database closed.'));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your job feed.');
    await expectReportIt('E110', 'settings');
  });
});
