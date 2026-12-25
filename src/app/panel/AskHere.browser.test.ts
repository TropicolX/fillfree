import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { withMotion } from '../../ui/browser-test-motion';
import { SidePanel } from '../SidePanel';
import type { Application, Seen } from './application';
import { panel, settled, TITLE } from './application-world';
import type { FitHere } from './fit-here';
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

/** A fit of `score`, with something in each of its lists. */
const fitOf = (score: number, named?: string): FitHere => ({
  score,
  fits: [{ kind: 'terms', terms: ['Tidal modelling'] }],
  gaps: [{ kind: 'years', asked: 7, have: 4 }],
  words: ['bridge simulators'],
  named,
});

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
 * A stand-in for saving: what's kept at each address, the fit of each application by its ID, and
 * each save answered when the test says.
 */
function savingOf(
  kept: Readonly<Record<string, KeptJob>> = {},
  fits: Readonly<Record<string, FitHere | Promise<FitHere | undefined>>> = {},
) {
  const looked: string[] = [];
  const answers: ((saved: Saved) => void)[] = [];
  const saving: Saving = {
    keptAt: (at) => {
      looked.push(at);
      return Promise.resolve(kept[at]);
    },
    keepWhy: () => Promise.resolve(true),
    whyAt: () => Promise.resolve(undefined),
    fitOf: (id) => Promise.resolve(fits[id]),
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
/** The card once it's the job's: one kept already. */
const keptJob = () => page.getByRole('region', { name: 'Second Officer' });
const howYouFit = () => page.getByRole('region', { name: 'How you fit this job' });
const saveButton = () => page.getByRole('button', { name: 'Save this job' });

describe('saving the job open on LinkedIn', () => {
  it('offers “Save this job” beside “Read Easy Apply”, and shows the job saved in its place', async () => {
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
    // The line that says so takes the focus "Skip" had, so the keyboard keeps its place.
    await expect.element(keptJob().getByRole('status')).toHaveFocus();
    // The card is the job's now, with the way on beside the way to it. The sentence stays on this
    // page, without what's done.
    await expect
      .element(keptJob())
      .toMatchTextContent(
        /^Second OfficerBrightwater PortsIn your applications, at Saved\.Open Easy.Apply on the job, then press “Read.Easy.Apply” here\.Read Easy ApplyOpen it$/,
      );
    await expect
      .element(keptJob().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(saveButton().elements()).toHaveLength(0);
  });

  it('takes the job off at “Undo”, and gives “Save this job” back with the focus', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf();
    draw(application, { ...saving, unsave: () => Promise.resolve(true) });
    await saveButton().click();
    answer({ is: 'saved', job: { ...SAVED, made: {} } });

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect.element(saveButton()).toHaveFocus();
    await expect.element(state()).toBeVisible();
    expect(keptJob().elements()).toHaveLength(0);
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

  it('sets where a saved job is and what it pays on a line each, and leaves no room for what it hasn’t', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf();
    draw(application, saving);
    const save = async (job: SavedJob) => {
      await saveButton().click();
      answer({ is: 'saved', job: { ...job, made: {} } });
      const saved = page.getByRole('region', { name: SAVED.title });
      await expect.element(saved.getByRole('button', { name: 'Undo' })).toBeVisible();
      return saved;
    };
    const { pay: _, ...unpaid } = SAVED;

    const whole = await save(SAVED);
    const at = whole.getByText(/^Brightwater Ports\s·\sRotterdam, Netherlands$/).element();
    const pays = whole.getByText('€60,000 to €70,000 a year').element();
    expect(pays.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      at.getBoundingClientRect().bottom,
    );

    root?.unmount();
    document.body.replaceChildren();
    draw(application, saving);
    const placed = await save({ ...unpaid, company: '' });
    await expect.element(placed.getByText('Rotterdam, Netherlands', { exact: true })).toBeVisible();

    root?.unmount();
    document.body.replaceChildren();
    draw(application, saving);
    const named = await save({ ...unpaid, company: '', place: '' });
    const lines = [...named.element().querySelectorAll('p')].map(({ textContent }) => textContent);
    expect(lines).not.toContain('');
  });

  it('names a job kept by its title alone where it has no company, and LinkedIn’s own line with no title', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { saving } = savingOf({
      [JOB_PAGE]: { id: 'a1', title: 'Second Officer', stage: 'interviewing' },
      [OTHER_JOB]: { id: 'a2', title: '', stage: 'saved' },
    });
    draw(application, saving);
    await expect
      .element(keptJob())
      .toMatchTextContent(/^Second OfficerIn your applications, at Interviewing\./);

    // An application begun by an answer has no listing: where it stands, and nothing to name.
    see(asking(OTHER_JOB));
    await expect
      .element(state())
      .toMatchTextContent(/^on LinkedIn, you start it\.In your applications, at Saved\./u);
    await expect
      .element(state().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a2`);
    expect(saveButton().elements()).toHaveLength(0);
  });

  it('says a job is in their applications already, from any list it’s open in', async () => {
    const list = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=officer';
    const { application } = beside(asking(list));
    const { saving, looked } = savingOf({ [JOB_PAGE]: KEPT });
    draw(application, saving);

    // By name, as the card's headline: nothing on it is about LinkedIn.
    await expect
      .element(keptJob())
      .toMatchTextContent(/^Second OfficerBrightwater PortsIn your applications, at Applied\./);
    expect(state().elements()).toHaveLength(0);
    await expect
      .element(keptJob().getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/a1`);
    expect(saveButton().elements()).toHaveLength(0);
    expect(looked).toEqual([JOB_PAGE]);
    // Found on a visit, it leaves the focus where it was.
    expect(document.activeElement).toBe(document.body);
  });

  it('shows a kept job’s score beside its name, and what makes it up under the card', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving } = savingOf({ [JOB_PAGE]: KEPT }, { a1: fitOf(82, 'Harbour work') });
    draw(application, saving);

    await expect.element(keptJob()).toBeVisible();
    await expect.element(keptJob().getByText('Fit 82 of 100')).toBeVisible();
    await expect.element(howYouFit()).toMatchTextContent(/Tidal modelling, which it asks for/u);
    await expect.element(howYouFit()).toMatchTextContent(/7 years; your roles add up to 4/u);
    await expect.element(howYouFit()).toMatchTextContent(/bridge simulators/u);
    // Which profile it's against, where they keep more than one.
    await expect.element(howYouFit()).toMatchTextContent(/from Harbour work and the posting/u);
    expect(keptJob().element().contains(howYouFit().element())).toBe(false);
  });

  it('shows nothing until it’s known if the job’s kept, and its fit where it is', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { promise, resolve } = Promise.withResolvers<FitHere | undefined>();
    const { saving, looked } = savingOf({ [JOB_PAGE]: KEPT }, { a1: promise });
    const drawn = new Set<string>();
    const watch = new MutationObserver(() => {
      for (const { textContent } of document.querySelectorAll('h2')) drawn.add(textContent);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    onTestFinished(() => {
      watch.disconnect();
    });
    draw(application, saving);

    await expect.poll(() => looked).toEqual([JOB_PAGE]);
    await new Promise((done) => setTimeout(done, 50));
    expect(keptJob().elements()).toHaveLength(0);
    // Not the card for a job that isn't kept, either, only to change.
    expect([...drawn]).toEqual([]);

    resolve(fitOf(41));
    await expect.element(keptJob().getByText('Fit 41 of 100')).toBeVisible();
  });

  it('goes from one job to the next, open after it, with nothing between', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { promise, resolve } = Promise.withResolvers<FitHere | undefined>();
    const { saving, looked } = savingOf(
      { [JOB_PAGE]: KEPT, [OTHER_JOB]: { ...KEPT, id: 'a2', title: 'Harbour Pilot' } },
      { a1: fitOf(82), a2: promise },
    );
    draw(application, saving);
    await expect.element(keptJob().getByText('Fit 82 of 100')).toBeVisible();

    see(asking(OTHER_JOB));

    // The card is the first job's, name and fit together, until the next one's are both known.
    await expect.poll(() => looked).toEqual([JOB_PAGE, OTHER_JOB]);
    await new Promise((done) => setTimeout(done, 50));
    await expect.element(keptJob().getByText('Fit 82 of 100')).toBeVisible();
    const other = page.getByRole('region', { name: 'Harbour Pilot' });
    expect(other.elements()).toHaveLength(0);

    resolve(undefined);
    await expect.element(other).toBeVisible();
    expect(page.getByText(/^Fit \d/u).elements()).toHaveLength(0);
    expect(howYouFit().elements()).toHaveLength(0);
  });

  it('puts a strong fit on the highlighter, and a lower one not', async () => {
    const { application, see } = beside(asking(JOB_PAGE));
    const { saving } = savingOf(
      { [JOB_PAGE]: KEPT, [OTHER_JOB]: { ...KEPT, id: 'a2', title: 'Harbour Pilot' } },
      { a1: fitOf(70), a2: fitOf(69) },
    );
    draw(application, saving);
    const ground = (score: number) =>
      getComputedStyle(page.getByText(String(score), { exact: true }).element()).backgroundColor;
    await expect.element(page.getByText('70', { exact: true })).toBeVisible();
    const strong = ground(70);

    see(asking(OTHER_JOB));
    await expect.element(page.getByText('69', { exact: true })).toBeVisible();
    expect(ground(69)).not.toBe(strong);
  });

  it('holds a long title beside its score, at the panel’s narrowest and widest', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const title = 'Senior Harbour Operations and Vessel Traffic Coordination Lead';
    const { saving } = savingOf({ [JOB_PAGE]: { ...KEPT, title } }, { a1: fitOf(82) });
    draw(application, saving);
    const card = page.getByRole('region', { name: title });
    await expect.element(card).toBeVisible();
    const element = card.element() as HTMLElement;
    const score = card.getByText('82', { exact: true }).element();
    for (const width of [288, 448]) {
      element.style.width = `${String(width)}px`;
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      const heading = card.getByRole('heading').element().getBoundingClientRect();
      const at = score.getBoundingClientRect();
      expect(heading.right).toBeLessThanOrEqual(at.left);
      expect(at.right).toBeLessThanOrEqual(element.getBoundingClientRect().right);
    }
    // A size down from the headline's, so it isn't a wall of words at the narrowest.
    const size = () => getComputedStyle(card.getByText(title).element()).fontSize;
    expect(size()).toBe('20px');
  });

  it('shows a job’s score as it’s saved, in room kept for it', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { promise, resolve } = Promise.withResolvers<FitHere | undefined>();
    const { saving, answer } = savingOf({}, { a1: promise });
    draw(application, saving);
    await saveButton().click();
    // A title that wraps beside it, and nothing under that, so its room is all that holds the card.
    const title = 'Second Officer, Harbour Ferries';
    const { pay: _, ...unpaid } = SAVED;
    answer({ is: 'saved', job: { ...unpaid, title, company: '', place: '' } });
    const saved = page.getByRole('region', { name: title });
    await expect.element(saved).toBeVisible();
    const size = () => {
      const { width } = saved.getByRole('heading').element().getBoundingClientRect();
      return [width, saved.element().getBoundingClientRect().height];
    };
    const before = size();

    resolve(fitOf(82));
    await expect.element(saved.getByText('Fit 82 of 100')).toBeVisible();
    // Nothing wraps again or moves down under their eyes.
    expect(size()).toEqual(before);
  });

  it('gives the title the whole card where there’s no fit to show', async () => {
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf();
    draw(application, saving);
    await saveButton().click();
    const title = 'Second Officer, Harbour Ferries and Pilot Boats, Weekend Nights';
    answer({ is: 'saved', job: { ...SAVED, title } });
    const saved = page.getByRole('region', { name: title });
    await expect.element(saved).toBeVisible();

    const card = saved.element();
    const inner = card.clientWidth - 2 * Number.parseFloat(getComputedStyle(card).paddingLeft);
    await expect
      .poll(() => saved.getByRole('heading').element().getBoundingClientRect().width)
      .toBe(inner);
  });

  it('is one card from the job to save to the job kept, coming on from the right', async () => {
    await withMotion();
    await page.viewport(480, 900);
    onTestFinished(() => page.viewport(414, 896));
    const { application } = beside(asking(JOB_PAGE));
    const { saving, answer } = savingOf({}, { a1: fitOf(82) });
    draw(application, { ...saving, unsave: () => Promise.resolve(true) });
    await expect.element(saveButton()).toBeVisible();
    const card = state().element();
    const animate = vi.spyOn(Element.prototype, 'animate');
    onTestFinished(() => {
      animate.mockRestore();
    });
    /** The sides the rows on the card, and those under it, came in from since the last press. */
    const cameFrom = () =>
      new Set(
        animate.mock.calls.flatMap(([frames], at) => {
          const row = animate.mock.contexts[at];
          const from = Array.isArray(frames) ? String(frames[0]?.['transform']) : '';
          return row instanceof Element && from.startsWith('translateX') ? [from] : [];
        }),
      );
    const { pay: _, ...unpaid } = SAVED;

    await saveButton().click();
    animate.mockClear();
    // Its page gave no pay, so the line that says so comes and goes with the rest.
    answer({ is: 'saved', job: { ...unpaid, made: {} } });
    await expect.element(page.getByText('Saved to your applications.')).toBeVisible();
    expect(page.getByRole('region', { name: 'Second Officer' }).element()).toBe(card);
    await expect.poll(cameFrom).toEqual(new Set(['translateX(12px)']));

    animate.mockClear();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(saveButton()).toBeVisible();
    expect(state().element()).toBe(card);
    await expect.poll(cameFrom).toEqual(new Set(['translateX(-12px)']));

    await saveButton().click();
    answer({ is: 'saved', job: unpaid });
    await expect.element(page.getByText('Saved to your applications.')).toBeVisible();
    animate.mockClear();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect.element(keptJob().getByText('In your applications, at Saved.')).toBeVisible();
    expect(keptJob().element()).toBe(card);
    await expect.poll(cameFrom).toEqual(new Set(['translateX(-12px)']));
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
    const { world } = await noFormAt(`${POSTING}/apply`);
    // At a form's own address, once the panel has looked its last for one still being drawn.
    while (world.waiting.length > 0) {
      world.waiting.shift()?.();
      await settled();
    }

    await expect
      .element(page.getByRole('status').filter({ hasText: 'No form on this page yet.' }))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Read the page again' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Go to the application' }).elements()).toHaveLength(0);
  });
});
