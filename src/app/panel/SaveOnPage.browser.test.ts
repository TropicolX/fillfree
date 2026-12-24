import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { lineOf, wordsIn } from '../../ui/browser-test-baseline';
import { withMotion } from '../../ui/browser-test-motion';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { SidePanel } from '../SidePanel';
import { field, panel, settled, TITLE } from './application-world';
import { savingIn, type Saved, type SavedJob, type Saving } from './saving';

/*
 * Saving the job on a page fillfree reads by itself, as a job board's: a made-up form at a
 * made-up address, saved through a stand-in.
 */

let root: Root | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** A database of its own, under `name`: another tab's connection to the same one, given it. */
function dbNamed(name: string = crypto.randomUUID()): AppDb {
  const db = new AppDb(name);
  opened.push(db);
  return db;
}

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';

const SAVED: SavedJob = {
  id: 'a1',
  title: TITLE,
  company: 'Harbourline',
  place: 'Harbourtown',
  stage: 'saved',
};

/** A stand-in for saving: what's kept at each address, what was asked, each save answered later. */
function savingOf(kept: Record<string, string> = {}) {
  const looked: string[] = [];
  const asked: [number, string | undefined][] = [];
  const answers: ((saved: Saved) => void)[] = [];
  const saving: Saving = {
    keptAt: (at) => {
      looked.push(at);
      const id = kept[at];
      return Promise.resolve(
        id === undefined
          ? undefined
          : {
              id,
              title: 'Second Officer',
              company: 'Brightwater Ports',
              stage: 'applied' as const,
            },
      );
    },
    keepWhy: () => Promise.resolve(true),
    whyAt: () => Promise.resolve(undefined),
    save: (tabId, frame) => {
      asked.push([tabId, frame]);
      return new Promise((answer) => {
        answers.push(answer);
      });
    },
  };
  const answer = (saved: Saved) => {
    answers.at(-1)?.(saved);
  };
  return { saving, kept, looked, asked, answer };
}

/** The side panel, 380px wide, beside a made-up form at `ADDRESS` with these fields. */
async function beside(saving: Saving, fields = [field('e1', 'First name')]) {
  const made = panel(fields);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields,
    address: ADDRESS,
  };
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, { application: made.app, saving, onAddResume: () => undefined }),
      ),
    );
  });
  await settled();
  return made;
}

const heading = () => page.getByRole('heading', { level: 1 });
const saveButton = () => page.getByRole('button', { name: 'Save this job' });
const openIt = () => page.getByRole('link', { name: 'Open it' });

/** That "Open it" is in the type of the line it ends, on the same baseline. */
function expectOneLine(line: Element, words: string, link: Element) {
  const said = lineOf(wordsIn(line, words));
  const open = lineOf(wordsIn(link, 'Open it'));
  expect(open.size).toBe(said.size);
  expect(open.baseline).toBeCloseTo(said.baseline, 1);
}

describe('saving the job on a page fillfree reads by itself', () => {
  it('offers “Save this job” under the page’s name, and shows the job saved in the body’s place', async () => {
    const { saving, looked, asked, answer } = savingOf();
    await beside(saving);

    await expect.element(saveButton()).toBeVisible();
    // Under the page's name, in its heading.
    expect(saveButton().element().closest('header')).toBe(heading().element().closest('header'));
    // Looked up as the live read starts, a moment after it's shown.
    await expect.poll(() => looked).toEqual([ADDRESS]);

    await saveButton().click();
    // Under way at once, and said only once it's taken a while, as most are done before then.
    await expect.element(saveButton()).toHaveAttribute('data-pending', 'true');
    await expect.element(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
    // Read in the frame the form is in.
    expect(asked).toEqual([[7, 'board']]);

    answer({ is: 'saved', job: SAVED });
    const said = page.getByRole('status').filter({ hasText: 'Saved to your applications.' });
    await expect.element(said).toHaveFocus();
    await expect
      .element(page.getByRole('region', { name: TITLE }))
      .toMatchTextContent(/Harbourline · Harbourtown/);
    expect(heading().elements()).toHaveLength(0);

    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await expect.element(heading()).toBeVisible();
    const kept = page.getByRole('status').filter({ hasText: 'In your applications' });
    await expect.element(kept).toHaveFocus();
    await expect
      .element(kept.getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(saveButton().elements()).toHaveLength(0);
  });

  it('shows the job’s score as it’s saved, from what’s kept of it', async () => {
    const { saving, answer } = savingOf();
    const fit = { score: 82, fits: [], gaps: [], words: [] };
    await beside({ ...saving, fitOf: (id) => Promise.resolve(id === 'a1' ? fit : undefined) });
    await saveButton().click();
    answer({ is: 'saved', job: SAVED });

    await expect
      .element(page.getByRole('region', { name: TITLE }))
      .toMatchTextContent(/Fit 82 of 100/);
  });

  it('brings the job saved in from the right, and the form back from the left at “Skip”', async () => {
    await withMotion();
    const { saving, answer } = savingOf();
    const fit = { score: 82, fits: [], gaps: [], words: [] };
    await beside({ ...saving, fitOf: () => Promise.resolve(fit) });
    // Slow enough to be seen on its way, however slow the machine.
    document.querySelector('main')?.style.setProperty('--duration-base', '60s');
    const comesFrom = (view: Element) =>
      (view.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes()[0]?.[
        'transform'
      ];

    await saveButton().click();
    answer({ is: 'saved', job: SAVED });
    const saved = page.getByRole('region', { name: TITLE });
    await expect.element(saved).toBeInTheDocument();
    expect(comesFrom(saved.element())).toBe('translateX(12px)');

    // A press waits for what it's on to be still, once all of it has come.
    await expect.element(saved.getByText('Fit 82 of 100')).toBeInTheDocument();
    for (const animation of document.getAnimations()) animation.finish();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    // The form's rows come in, its foot staying at the window's edge.
    await expect.element(heading()).toBeInTheDocument();
    const [first] = page.getByRole('article', { name: TITLE }).element().children;
    expect(first && comesFrom(first)).toBe('translateX(-12px)');
  });

  it('sets “Open it” on the line it ends, in that line’s type, where the job’s kept', async () => {
    const { saving } = savingOf({ [ADDRESS]: 'a1' });
    await beside(saving);
    const kept = page.getByRole('status').filter({ hasText: 'In your applications' });
    await expect.element(kept).toBeVisible();
    expectOneLine(kept.element(), 'In your applications', openIt().element());
  });

  it('takes the job off at “Undo”, and gives “Save this job” back with the focus', async () => {
    const { saving, answer } = savingOf();
    const undone: SavedJob[] = [];
    saving.unsave = (job) => {
      undone.push(job);
      return Promise.resolve(true);
    };
    await beside(saving);
    await saveButton().click();
    answer({ is: 'saved', job: { ...SAVED, made: { jobId: 'j1' } } });
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect.element(undo).toBeVisible();
    expectOneLine(undo.element(), 'Undo', openIt().element());

    await userEvent.click(undo);

    await expect.element(saveButton()).toHaveFocus();
    expect(undone.map(({ id }) => id)).toEqual(['a1']);
    expect(page.getByText('Saved to your applications.').elements()).toHaveLength(0);
  });

  it('says a save wasn’t undone, with its code, and keeps the job saved, to try again', async () => {
    const { saving, answer } = savingOf();
    const undos: ((undone: boolean) => void)[] = [];
    saving.unsave = () =>
      new Promise((undone) => {
        undos.push(undone);
      });
    await beside(saving);
    await saveButton().click();
    answer({ is: 'saved', job: { ...SAVED, made: {} } });
    const undo = page.getByRole('button', { name: 'Undo' });

    await userEvent.click(undo);
    undos.shift()?.(false);
    await expect.element(page.getByText(ERRORS.saveNotUndone.words)).toBeVisible();
    await expect.element(page.getByText(/E193/u)).toBeVisible();
    await expect.element(page.getByText('Saved to your applications.')).toBeVisible();

    // Tried again, what went wrong isn't said till it has.
    await userEvent.click(undo);
    await expect.poll(() => page.getByText(ERRORS.saveNotUndone.words).elements()).toHaveLength(0);
    undos.shift()?.(true);
    await expect.element(saveButton()).toHaveFocus();
  });

  it('offers no “Undo” where the application was there before the save', async () => {
    const { saving, answer } = savingOf();
    await beside(saving);
    await saveButton().click();
    answer({ is: 'saved', job: SAVED });

    await expect.element(openIt()).toBeVisible();
    expect(page.getByRole('button', { name: 'Undo' }).elements()).toHaveLength(0);
  });

  it('says a job kept already is in their applications, and where it stands', async () => {
    const { saving } = savingOf({ [ADDRESS]: 'a1' });
    await beside(saving);

    // Not by name: the form's own heading says which job it is.
    await expect
      .element(page.getByRole('status').filter({ hasText: 'In your applications' }))
      .toMatchTextContent(/^In your applications, at AppliedOpen it$/u);
    expect(saveButton().elements()).toHaveLength(0);
  });

  it('says where a kept job stands as it moves on the board, from another tab', async () => {
    const db = dbNamed();
    await new RecordsRepository(db).keep({ address: ADDRESS, title: TITLE });
    await beside(savingIn(db, () => Promise.reject(new Error('Not read here.'))));
    const kept = page.getByRole('status').filter({ hasText: 'In your applications' });
    await expect.element(kept).toMatchTextContent(/^In your applications, at SavedOpen it$/u);

    // The board, in another tab, on its own connection to the same database.
    const board = new RecordsRepository(dbNamed(db.name));
    const record = await board.at(ADDRESS);
    await board.move(record?.id ?? '', 'interviewing');

    await expect
      .element(kept)
      .toMatchTextContent(/^In your applications, at InterviewingOpen it$/u);
  });

  it('keeps “Saving…” till the save answers, though the application is kept before it does', async () => {
    const db = dbNamed();
    const kept = savingIn(db, () => Promise.reject(new Error('Not read here.')));
    let found = false;
    const saving: Saving = {
      ...kept,
      keptAt: async (at) => {
        const job = await kept.keptAt(at);
        found ||= job !== undefined;
        return job;
      },
      // Keeps the application, then holds its answer.
      save: async () => {
        await new RecordsRepository(db).keep({ address: ADDRESS, title: TITLE });
        return new Promise<Saved>(() => undefined);
      },
    };
    await beside(saving);

    await saveButton().click();
    // Looked up again as the application was kept, and found.
    await expect.poll(() => found).toBe(true);
    await expect.element(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
    expect(
      page.getByRole('status').filter({ hasText: 'In your applications' }).elements(),
    ).toHaveLength(0);
  });

  it('says why it wasn’t saved, with its code and the site’s name, and keeps the button', async () => {
    const { saving, answer } = savingOf();
    await beside(saving);
    await saveButton().click();
    answer({ is: 'failed', error: ERRORS.jobUnsaved });

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save this job. Try again.');
    await expect
      .element(page.getByRole('link', { name: 'Report it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/report?code=E164&site=another+site&step=saving`);
    await expect.element(saveButton()).toBeVisible();
  });

  it('keeps “Save this job” in its place while the form fills, not pressed till the fill ends', async () => {
    const { saving, looked, asked } = savingOf();
    const made = await beside(saving);
    const held = Promise.withResolvers<undefined>();
    made.world.fillHeld = held.promise;
    await expect.element(saveButton()).toBeEnabled();
    const atRest = page
      .getByText(/^Ready to fill/u)
      .element()
      .getBoundingClientRect().top;

    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));
    const filling = page.getByText('Filling the form.');
    await expect.element(filling).toBeVisible();
    await expect.element(saveButton()).toBeDisabled();
    expect(filling.element().getBoundingClientRect().top).toBe(atRest);
    await userEvent.click(saveButton(), { force: true });
    expect(asked).toEqual([]);

    held.resolve(undefined);
    await expect.element(saveButton()).toBeEnabled();
    // Looked up again once the fill ends, as filling can keep the job.
    await expect.poll(() => looked).toEqual([ADDRESS, ADDRESS]);
  });

  it('keeps a save that answers during a fill saying “Saving…” till the fill ends', async () => {
    const { saving, answer } = savingOf();
    const made = await beside(saving);
    await saveButton().click();
    await expect.element(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
    const held = Promise.withResolvers<undefined>();
    made.world.fillHeld = held.promise;
    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));
    await expect.element(page.getByText('Filling the form.')).toBeVisible();

    answer({ is: 'saved', job: SAVED });
    // Two frames: the answer would be drawn by then, were it taken.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    await settled();
    // The form still fills under its heading; the job saved waits.
    await expect.element(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await expect.element(page.getByText('Filling the form.')).toBeVisible();
    const said = page.getByRole('status').filter({ hasText: 'Saved to your applications.' });
    expect(said.elements()).toHaveLength(0);

    held.resolve(undefined);
    await expect.element(said).toHaveFocus();
  });

  it('looks again whether the job is kept once a run has filled the form', async () => {
    const { saving, kept, looked } = savingOf();
    await beside(saving);
    await expect.element(saveButton()).toBeVisible();

    // A run keeps the application as it fills.
    kept[ADDRESS] = 'a1';
    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));

    await expect
      .element(page.getByRole('status').filter({ hasText: 'In your applications' }))
      .toBeVisible();
    expect(looked).toEqual([ADDRESS, ADDRESS]);
  });

  it('opens the form’s why question with what they tapped as they saved the job', async () => {
    const WHY = 'Why do you want to work at Harbourline?';
    const { saving, answer } = savingOf();
    const { world } = await beside(saving, [
      field('e1', 'First name'),
      field('e5', WHY, { kind: 'longText', required: true }),
    ]);
    // Kept where the panel's look at the page finds it.
    saving.keepWhy = (_, why) => {
      if (why !== undefined) world.whys[ADDRESS] = why;
      return Promise.resolve(true);
    };

    await saveButton().click();
    answer({ is: 'saved', job: SAVED });
    await userEvent.click(page.getByRole('button', { name: 'The mission', exact: true }));
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await userEvent.click(page.getByRole('button', { name: 'Fill it' }));

    // The form's question names the chips: it asks what drew them already.
    const drew = page.getByRole('toolbar', { name: WHY });
    await expect
      .element(drew.getByRole('button', { name: 'The mission', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(drew)
      .toHaveAccessibleDescription(
        'Tapped as you saved the job. The pay stays out of your answer.',
      );
  });
});
