import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { SidePanel } from '../SidePanel';
import type { Application, Seen } from './application';
import { panel, settled, TITLE } from './application-world';
import { missingWords } from './JobSaved';
import type { KeptJob, Saved, SavedJob, Saving } from './saving';

/* Saving a made-up job from the side panel on LinkedIn, where fillfree reads only when asked. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';
const JOB_PAGE = 'https://www.linkedin.com/jobs/view/4100000000/';
const OTHER_JOB = 'https://www.linkedin.com/jobs/view/4100000001/';

const SAVED: SavedJob = {
  id: 'a1',
  title: 'Second Officer',
  company: 'Brightwater Ports',
  place: 'Rotterdam, Netherlands',
  pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' },
  stage: 'saved',
};

/** The job at `JOB_PAGE`, kept already. */
const KEPT: KeptJob = {
  id: 'a1',
  title: 'Second Officer',
  company: 'Brightwater Ports',
  stage: 'applied',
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

/** A stand-in for saving: what's kept, and each save answered when the test says. */
function savingOf(kept: Readonly<Record<string, KeptJob>> = {}) {
  const looked: string[] = [];
  const answers: ((saved: Saved) => void)[] = [];
  const saving: Saving = {
    keptAt: (at) => {
      looked.push(at);
      return Promise.resolve(kept[at]);
    },
    keepWhy: () => Promise.resolve(true),
    whyAt: () => Promise.resolve(undefined),
    save: () =>
      new Promise((answer) => {
        answers.push(answer);
      }),
  };
  /** Answers the latest save. */
  const answer = (saved: Saved) => {
    answers.at(-1)?.(saved);
  };
  return { saving, looked, answers, answer };
}

const draw = (application: Application, saving: Saving) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, { application, saving, onAddResume: () => undefined }),
      ),
    );
  });
};

const asking = (at: string): Seen => ({ is: 'ask', tabId: 7, page: at });
const state = () => page.getByRole('region', { name: /^on LinkedIn, you/ });
const saveButton = () => page.getByRole('button', { name: 'Save this job' });

describe('saving the job open on LinkedIn', () => {
  it('offers “Save this job” under “Read Easy Apply”, and shows the job saved in its place', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answers, answer } = savingOf();
    draw(application, saving);

    await expect.element(saveButton()).toBeVisible();
    await expect
      .element(state())
      .toMatchTextContent(
        /Open Easy.Apply on the job, then press “Read.Easy.Apply” here\. Or save the job for later\./,
      );
    // The names held together, so "Easy" never ends a line without "Apply", nor the button's
    // name a line in its middle.
    expect(state().element().textContent).toContain('Open Easy\u00a0Apply on');
    expect(state().element().textContent).toContain('“Read\u00a0Easy\u00a0Apply”');
    const buttons = state().getByRole('button').elements();
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Read Easy Apply',
      'Save this job',
    ]);

    await saveButton().click();
    const pending = page.getByRole('button', { name: 'Saving…' });
    await expect.element(pending).toBeVisible();
    // A second press while it saves starts nothing.
    await pending.click({ force: true });
    expect(answers).toHaveLength(1);

    answer({ is: 'saved', job: SAVED });
    const said = page.getByRole('status');
    await expect.element(said).toMatchTextContent('Saved to your applications.');
    await expect.element(said).toHaveFocus();
    const saved = page.getByRole('region', { name: 'Second Officer' });
    await expect.element(saved.getByRole('heading', { name: 'Second Officer' })).toBeVisible();
    await expect.element(saved).toMatchTextContent(/Brightwater Ports · Rotterdam, Netherlands/);
    await expect.element(saved).toMatchTextContent(/€60,000 to €70,000 a year/);
    await expect.element(saved).not.toMatchTextContent(/couldn’t find/);
    const open = saved.getByRole('link', { name: 'Open it' });
    await expect.element(open).toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    await expect.element(open).toHaveAttribute('target', '_blank');
    expect(page.getByRole('button', { name: 'Read Easy Apply' }).elements()).toHaveLength(0);

    // The keyboard goes from the line that took focus to "Open it", then what drew them: its
    // chips, its line, and "Skip", as nothing's said.
    await userEvent.tab();
    await expect.element(open).toHaveFocus();
    await userEvent.tab();
    await expect.element(page.getByRole('button', { name: 'The product' })).toHaveFocus();
    await userEvent.tab();
    await expect
      .element(page.getByRole('textbox', { name: 'In your own words (optional)' }))
      .toHaveFocus();
    await userEvent.tab();
    await expect.element(page.getByRole('button', { name: 'Skip' })).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await expect.element(state()).toMatchTextContent(/In your applications/);
    // The line that says so takes the focus "Skip" had, so the keyboard keeps its place.
    await expect.element(state().getByRole('status')).toHaveFocus();
    await expect
      .element(state().getByRole('status'))
      .toHaveTextContent(
        'In your applications, at Saved: Second Officer at Brightwater Ports.Open it',
      );
    await expect
      .element(state().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(saveButton().elements()).toHaveLength(0);
    await expect
      .element(state())
      .toMatchTextContent(
        /Open Easy.Apply on the job, then press “Read.Easy.Apply” here\.(?! Or save)/,
      );
  });

  it('names what the job’s page didn’t show, in one line', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf();
    draw(application, saving);
    await saveButton().click();
    answer({
      is: 'saved',
      job: { id: 'a1', title: 'Second Officer', company: '', place: '', stage: 'saved' },
    });

    const saved = page.getByRole('region', { name: 'Second Officer' });
    await expect
      .element(saved)
      .toMatchTextContent(/fillfree couldn’t find its company, location or pay on the page\./);
    expect(missingWords({ ...SAVED, place: '' })).toBe(
      'fillfree couldn’t find its location on the page.',
    );
    const { pay: _, ...unpaid } = SAVED;
    expect(missingWords({ ...unpaid, company: '' })).toBe(
      'fillfree couldn’t find its company or pay on the page.',
    );
    expect(missingWords(SAVED)).toBeUndefined();
  });

  it('names a job kept by its title alone where it has no company, and not at all with no title', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { saving } = savingOf({
      [JOB_PAGE]: { id: 'a1', title: 'Second Officer', stage: 'interviewing' },
      [OTHER_JOB]: { id: 'a2', title: '', stage: 'saved' },
    });
    draw(application, saving);
    await expect
      .element(state().getByRole('status'))
      .toHaveTextContent('In your applications, at Interviewing: Second Officer.Open it');

    see(asking(OTHER_JOB));
    await expect
      .element(state().getByRole('status'))
      .toMatchTextContent(/^In your applications, at SavedOpen it$/u);
  });

  it('says a job is in their applications already, from any list it’s open in', async () => {
    const list = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=officer';
    const { application } = beside(asking(list));
    const { saving, looked } = savingOf({ [JOB_PAGE]: KEPT });
    draw(application, saving);

    // By name: nothing else on the brand ground says which job it is.
    await expect
      .element(state().getByRole('status'))
      .toHaveTextContent(
        'In your applications, at Applied: Second Officer at Brightwater Ports.Open it',
      );
    await expect
      .element(state().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(saveButton().elements()).toHaveLength(0);
    expect(looked).toEqual([JOB_PAGE]);
    // Found on a visit, it leaves the focus where it was.
    expect(document.activeElement).toBe(document.body);
  });

  it('offers nothing to save where no job is open', async () => {
    const { application } = beside(asking('https://www.linkedin.com/feed/'));
    const { saving, looked } = savingOf();
    draw(application, saving);

    await expect
      .element(state())
      .toMatchTextContent(
        /Open Easy.Apply on the job, then press “Read.Easy.Apply” here\.(?! Or save)/,
      );
    expect(saveButton().elements()).toHaveLength(0);
    expect(looked).toEqual([]);
  });

  it('says why nothing was saved, with its code, and saves when tried again', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answers, answer } = savingOf();
    draw(application, saving);
    await saveButton().click();
    answer({ is: 'failed', error: ERRORS.jobUnfound });

    await expect
      .element(page.getByRole('alert'))
      .toMatchTextContent('fillfree couldn’t find a job on this page.');
    const report = state().getByRole('link', { name: 'Report it' });
    await expect.element(state()).toMatchTextContent(/Code E309 · Report it/);
    await expect
      .element(report)
      .toHaveAttribute('href', `${DASHBOARD}#/report?code=E309&site=LinkedIn&step=saving`);

    await saveButton().click();
    expect(answers).toHaveLength(2);
    // The words go while it tries again.
    expect(page.getByRole('alert').elements()).toHaveLength(0);
    answer({ is: 'saved', job: SAVED });
    await expect
      .element(page.getByRole('status'))
      .toMatchTextContent('Saved to your applications.');
  });

  it('starts afresh when another job opens, from whether that one is kept', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { saving, looked, answer } = savingOf();
    draw(application, saving);
    await saveButton().click();
    answer({ is: 'saved', job: SAVED });
    await expect.element(page.getByRole('status')).toBeVisible();

    const other = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000001';
    see(asking(other));

    await expect.element(saveButton()).toBeVisible();
    expect(page.getByRole('status').elements()).toHaveLength(0);
    // Looked up as the live read starts, a moment after it's shown.
    await expect
      .poll(() => looked)
      .toEqual([JOB_PAGE, 'https://www.linkedin.com/jobs/view/4100000001/']);
  });

  it('drops a save that answers after another job opened', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf();
    draw(application, saving);
    await saveButton().click();
    await expect.element(page.getByRole('button', { name: 'Saving…' })).toBeVisible();

    see(asking('https://www.linkedin.com/jobs/search/?currentJobId=4100000001'));
    await expect.element(saveButton()).toBeVisible();
    answer({ is: 'saved', job: SAVED });

    // The job saved isn't the one open now: its "Save this job" stays.
    await expect.element(saveButton()).toBeVisible();
    await new Promise((done) => {
      setTimeout(done, 100);
    });
    expect(page.getByRole('status').elements()).toHaveLength(0);
    await expect.element(saveButton()).toBeVisible();
  });
});

describe('“Read Easy Apply” with no form to read', () => {
  // Easy Apply closed, or open on its review step: either is no fields at the job's address, and
  // the panel can't tell them apart, so its line has to be true of both.
  it('says there’s nothing to fill, and to open Easy Apply if it’s closed, with “Read Easy Apply” again to press', async () => {
    const made = panel([]);
    made.world.beside = {
      is: 'application',
      tabId: 7,
      frame: 'board',
      title: TITLE,
      fields: [],
      address: JOB_PAGE,
    };
    draw(made.app, savingOf().saving);
    await settled();

    const said = page.getByRole('status').filter({ hasText: 'Nothing to fill here.' });
    await expect.element(said).toBeVisible();
    // The name held together, so "Easy" never ends a line without "Apply".
    expect(said.element().textContent).toBe(
      'Nothing to fill here. Open Easy\u00a0Apply if it’s closed, then read it here.',
    );
    await expect.element(page.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    // Not the line for a board's page, which promises a read once the application is open.
    expect(page.getByText('No form on this page yet.').elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: 'Read the page again' }).elements()).toHaveLength(0);
  });
});

describe('a board’s posting whose form is a page of its own (DESIGN 7)', () => {
  const POSTING = 'https://jobs.lever.co/practice-studio/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e';

  /** The panel beside a page with no form, at `address`. */
  async function noFormAt(address: string) {
    const made = panel([]);
    made.world.beside = {
      is: 'application',
      tabId: 7,
      frame: 'board',
      title: TITLE,
      fields: [],
      address,
    };
    draw(made.app, savingOf().saving);
    await settled();
    return made;
  }

  it('says the form is on a page of its own, and goes there in one press', async () => {
    const { world } = await noFormAt(POSTING);

    await expect
      .element(page.getByRole('status').filter({ hasText: 'This page is the job’s posting.' }))
      .toHaveTextContent('This page is the job’s posting. Its form is on a page of its own.');
    expect(page.getByRole('button', { name: 'Read the page again' }).elements()).toHaveLength(0);
    await page.getByRole('button', { name: 'Go to the application' }).click();

    expect(world.went).toEqual([{ tabId: 7, address: `${POSTING}/apply` }]);
  });

  it('keeps the line for any other page with no form, and its “Read the page again”', async () => {
    await noFormAt(`${POSTING}/apply`);

    await expect
      .element(page.getByRole('status').filter({ hasText: 'No form on this page yet.' }))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Read the page again' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Go to the application' }).elements()).toHaveLength(0);
  });
});
