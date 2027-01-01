import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Toasts } from '../../ui/components/Toast';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { JobBoardSetting } from './JobBoardSetting';
import type { StartupJobsKey, StartupJobsNow } from './startup-jobs-key';

/* Their own key for Startup Jobs in Settings' "Job board": pasted, tried, kept and removed. */

const COUNTS = { jobs: 1, places: { SE: 1 } };

let root: Root;
let now: StartupJobsNow | undefined;
/** Whether it couldn't be read. */
let isUnread: boolean;
const listeners = new Set<() => void>();
const changed = () => {
  for (const each of listeners) each();
};
/** The keys pasted, and what comes of each. */
let tried: string[];
let comes: () => ReturnType<StartupJobsKey['keep']>;
let removes: () => ReturnType<StartupJobsKey['remove']>;
const NONE: StartupJobsNow = { key: 'none', isRead: true, jobs: 3, coming: false };
const KEPT: StartupJobsNow = { key: 'kept', isRead: true, jobs: 244, coming: false };
const stands = (at: StartupJobsNow) => {
  now = at;
  changed();
};
beforeEach(() => {
  now = NONE;
  isUnread = false;
  tried = [];
  comes = () => {
    stands(KEPT);
    return Promise.resolve('kept');
  };
  removes = () => {
    stands(NONE);
    return Promise.resolve(() => {
      stands(KEPT);
      return Promise.resolve();
    });
  };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  document.body.innerHTML = '';
});

function show({ places = ['SE'], opened = false }: { places?: string[]; opened?: boolean } = {}) {
  const board = {
    now: {
      subscribe: () => () => undefined,
      value: () => at,
    },
    choose: () => Promise.resolve(),
    ask: () => Promise.resolve(true),
  };
  const at = { places, counts: COUNTS, here: 1, at: { files: 1, startupJobs: 0 } };
  const startupJobs: StartupJobsKey = {
    now: {
      subscribe: (tell) => {
        listeners.add(tell);
        return () => listeners.delete(tell);
      },
      value: () => now,
      isUnread: () => isUnread,
    },
    keep: (key) => {
      tried.push(key);
      return comes();
    },
    remove: () => removes(),
  };
  root.render(
    createElement(
      ShownAt.Provider,
      { value: { step: 'settings' } },
      createElement(JobBoardSetting, { board, startupJobs, opened }),
      createElement(Toasts),
    ),
  );
}

const part = () => page.getByRole('group', { name: 'Startup Jobs' });
const heading = () => page.getByRole('heading', { name: 'Startup Jobs' });
const field = () => page.getByLabelText('Your key');
const save = () => page.getByRole('button', { name: 'Save key' });

describe('Settings’ key for Startup Jobs', () => {
  it('is offered once they’ve chosen countries to read it for', async () => {
    now = { ...NONE, isRead: false };
    show({ places: [] });
    await expect.element(page.getByRole('button', { name: 'Choose countries' })).toBeVisible();
    await expect.element(part()).not.toBeInTheDocument();
    stands(NONE);
    await expect.element(part()).toBeVisible();
    await expect.element(part()).toMatchTextContent(/Its newest jobs come by themselves\./);
    await expect.element(field()).toHaveAttribute('type', 'password');
    await expect
      .element(page.getByRole('link', { name: 'Get a key' }))
      .toHaveAttribute('href', 'https://startup.jobs/account/api_keys');
    // Not where it was opened for, so the keyboard stays where it was.
    await expect.element(heading()).not.toHaveFocus();
  });

  it('has the keyboard where the page was opened for it, once it’s read', async () => {
    now = undefined;
    show({ opened: true });
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    await expect.element(part()).not.toBeInTheDocument();
    stands(NONE);
    await expect.element(heading()).toHaveFocus();
    // Once: what comes later leaves the keyboard where they've put it.
    await field().click();
    stands({ ...NONE, jobs: 4 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(field()).toHaveFocus();
  });

  it('keeps one that’s taken, and says what it’s brought', async () => {
    show();
    await field().fill('  sj_harbour ');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(part().getByRole('status'))
      .toMatchTextContent(/^Your key is saved\. 244 jobs from the last two weeks\.$/);
    expect(tried).toEqual(['sj_harbour']);
    await expect.element(field()).not.toBeInTheDocument();
    await expect.element(heading()).toHaveFocus();

    const said = async (at: Partial<StartupJobsNow>, words: string) => {
      stands({ ...KEPT, ...at });
      await expect
        .element(part().getByRole('status'))
        .toHaveTextContent(`Your key is saved. ${words}`);
    };
    await said({ jobs: 0, coming: true }, 'Its jobs are on their way.');
    await said({ jobs: 1, coming: true }, '1 job so far, with more coming.');
    await said({ jobs: 1240, coming: true }, '1,240 jobs so far, with more coming.');
    await said({ jobs: 1 }, '1 job from the last two weeks.');
    await said({ jobs: 0 }, 'It has no jobs from the last two weeks in the countries above.');
  });

  it('says what’s wrong with one beside it, and takes the next', async () => {
    show();
    await save().click();
    await expect.element(part().getByRole('alert')).toHaveTextContent('Paste your key first.');
    await expect.element(field()).toHaveFocus();
    expect(tried).toEqual([]);

    comes = () => Promise.resolve('refused');
    await field().fill('sj_old');
    await expect.element(part().getByRole('alert')).not.toBeInTheDocument();
    await save().click();
    const refused = 'Startup Jobs didn’t accept this key. Check that the whole key was copied.';
    await expect.element(part().getByRole('alert')).toHaveTextContent(refused);
    await expect.element(field()).toHaveAccessibleDescription(refused);
    await expect.element(field()).toHaveValue('sj_old');

    // Sent again as it is: Startup Jobs may only just have made it.
    comes = () => Promise.resolve('unreached');
    await save().click();
    await expect
      .element(part().getByRole('alert'))
      .toHaveTextContent(
        'Startup Jobs didn’t answer, so the key isn’t saved. Try again in a minute.',
      );
    await expectReportIt('E612', 'settings');

    comes = () => Promise.reject(new Error('No room.'));
    await save().click();
    await expect
      .element(part().getByRole('alert'))
      .toHaveTextContent('That didn’t save. Try again.');
    expect(tried).toEqual(['sj_old', 'sj_old', 'sj_old']);
  });

  it('tries one at a time, and says it’s trying', async () => {
    let answer: (() => void) | undefined;
    comes = () =>
      new Promise((resolve) => {
        answer = () => {
          stands(KEPT);
          resolve('kept');
        };
      });
    show();
    await field().fill('sj_harbour');
    await save().click();
    await expect.element(page.getByRole('button', { name: 'Trying it' })).toBeVisible();
    await page.getByRole('button', { name: 'Trying it' }).click({ force: true });
    expect(tried).toHaveLength(1);
    answer?.();
    await expect.element(page.getByRole('button', { name: 'Remove key' })).toBeVisible();
  });

  it('removes one, and puts it back', async () => {
    now = KEPT;
    show();
    await page.getByRole('button', { name: 'Remove key' }).click();
    await expect.element(field()).toBeVisible();
    await expect.element(heading()).toHaveFocus();
    await expect
      .element(page.getByText('Key removed. The jobs it brought go within a week.'))
      .toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(page.getByRole('button', { name: 'Remove key' })).toBeVisible();
  });

  it('says so where one removed couldn’t be put back, and never that it was', async () => {
    now = KEPT;
    removes = () => {
      stands(NONE);
      return Promise.resolve(() => Promise.reject(new Error('No room.')));
    };
    show();
    await page.getByRole('button', { name: 'Remove key' }).click();
    expect(await saidOnceUndone()).toBe('');
    await expect.element(part().getByRole('alert')).toBeVisible();
    await expect.element(field()).toBeVisible();
  });

  it('is there for a job they’ve kept from there, with no country chosen', async () => {
    const none = { isRead: false, jobs: 0 };
    now = { ...NONE, ...none };
    comes = () => {
      stands({ ...KEPT, ...none });
      return Promise.resolve('kept');
    };
    removes = () => {
      stands({ ...NONE, ...none });
      return Promise.resolve(() => Promise.resolve());
    };
    show({ places: ['unsaid'], opened: true });
    await expect.element(heading()).toHaveFocus();
    await expect
      .element(part())
      .toMatchTextContent(/brings the posting of a job you’ve kept from there\./);
    await expect.element(part()).not.toMatchTextContent(/Its newest jobs/);
    await field().fill('sj_harbour');
    await save().click();
    await expect
      .element(part().getByRole('status'))
      .toMatchTextContent(/^Your key is saved\. Choose countries to see its jobs\.$/);

    // Opened for nothing now: a key they have can still be removed, and the keyboard keeps its place.
    root.unmount();
    root = createRoot(document.body.appendChild(document.createElement('div')));
    show({ places: ['unsaid'] });
    await page.getByRole('button', { name: 'Remove key' }).click();
    await expect.element(heading()).toHaveFocus();
    await expect.element(field()).toBeVisible();
  });

  it('says so where one couldn’t be removed', async () => {
    now = KEPT;
    removes = () => Promise.reject(new Error('No room.'));
    show();
    await page.getByRole('button', { name: 'Remove key' }).click();
    await expect.element(part().getByRole('alert')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Remove key' })).toBeVisible();
  });

  const REFUSED: StartupJobsNow = { ...KEPT, key: 'refused' };
  const words = 'Startup Jobs doesn’t accept your key any more. Paste a new one.';
  it('asks for another where the one kept isn’t taken any more', async () => {
    now = REFUSED;
    show();
    await expect.element(field()).toHaveAccessibleDescription(words);
    // It's how things stand as the page opens, so nothing's read out over it.
    await expect.element(part().getByRole('alert')).not.toBeInTheDocument();
    await field().fill('sj_new');
    await expect.element(page.getByText(words)).not.toBeInTheDocument();
    await save().click();
    await expect.element(page.getByText(/^Your key is saved/)).toBeVisible();
  });

  it('says under its name where it can’t be read, until it can', async () => {
    now = undefined;
    isUnread = true;
    show();
    await expect
      .element(part().getByRole('alert'))
      .toMatchTextContent(/^fillfree couldn’t read these settings\./);
    await expectReportIt('E108', 'settings');
    // The countries were read, and can still be changed.
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    isUnread = false;
    stands(NONE);
    await expect.element(field()).toBeVisible();
    expect(part().getByRole('alert').elements()).toHaveLength(0);
  });

  it('removes one that isn’t taken any more', async () => {
    now = REFUSED;
    show();
    await page.getByRole('button', { name: 'Remove key' }).click();
    await expect.element(heading()).toHaveFocus();
    await expect.element(page.getByText(words)).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Remove key' })).not.toBeInTheDocument();
    await expect.element(field()).toBeVisible();
  });
});
