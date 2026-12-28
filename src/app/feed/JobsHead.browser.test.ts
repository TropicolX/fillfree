import { createElement, type ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { Job } from '../../jobs/job';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { JobsHere } from './asked-jobs';
import { FitScores, type FitInUse, type PostingsOf } from './fit-scores';
import { feedAlone } from './job-board';
import { JobsHead } from './JobsHead';
import type { SinceWords } from './since-words';
import type { Week } from './use-week';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const job = (id: number, more: Partial<Job> = {}): Job =>
  Job.parse({
    id: `j${String(id)}`,
    createdAt: id,
    updatedAt: id,
    source: 'remote-ok',
    sourceId: String(id),
    title: `Fleet Planner ${String(id)}`,
    company: 'Northwind Freight',
    place: 'Ystad, Sweden',
    listing: `https://remoteok.com/remote-jobs/${String(id)}`,
    ...more,
  });

/** One job on Remote OK and on Lever, so the jobs below come from two boards. */
const onTwo = job(1, {
  alsoOn: [{ source: 'lever', sourceId: 'northwind/1', listing: 'https://jobs.lever.co/n/1' }],
});

/** Each job's posting, by its id: one line it asks for, or none kept. */
const postingsOf =
  (kept: Record<string, string>): PostingsOf =>
  (ids) =>
    Promise.resolve(
      ids.map((id) => {
        const line = kept[id];
        return line === undefined
          ? undefined
          : {
              jobId: id,
              from: `remote-ok|${id}`,
              stamp: '0'.repeat(64),
              parts: [{ headings: ['What you bring'], lines: [line] }],
            };
      }),
    );

/** A fit that scores a posting asking for tidal modelling 82, and any other 54. */
const fitOf = (named?: string): FitInUse => ({
  of: (asks) => ({
    score: JSON.stringify(asks).includes('tidal') ? 82 : 54,
    fits: [],
    gaps: [],
    words: [],
  }),
  ...(named !== undefined && { named }),
});

/** What the page has of these jobs for its head, with a count of their fits once they're worked out. */
const allOf = (jobs: Job[], scores?: FitScores) =>
  new JobsHere(feedAlone(jobs), {
    ...{ look: { feed: 0, files: 0, startupJobs: 0 }, readAt: 0, scores },
  }).all();

/**
 * The head, once every job's fit is worked out, with the week's applications where `week`, and
 * what came since the last visit where `since`; in `countries`, where they chose some.
 */
async function show(
  jobs: Job[],
  kept: Record<string, string>,
  fit: FitInUse | undefined,
  week?: Week,
  since?: SinceWords,
  countries?: ReactNode,
  isScoring?: boolean,
) {
  const scores = fit && new FitScores(fit.of, postingsOf(kept));
  await scores?.askAll(jobs);
  const all = await allOf(jobs, scores);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(JobsHead, {
        all,
        fit,
        tally: all.tally,
        isScoring,
        resumeVisit: 'https://setup.example/#/resume',
        week,
        since,
        countries,
        children: createElement('div', { role: 'search', 'aria-label': 'Jobs' }),
      }),
    );
  });
}

const head = () => page.getByRole('banner');
/** The states of the week's bar's segments, in order. */
const segments = () =>
  [...head().element().querySelectorAll('[data-state]')].map((each) =>
    each.getAttribute('data-state'),
  );

/** What it says of the week, as it's read out. */
const said = () =>
  [...head().element().querySelectorAll('p')].find((each) => each.textContent.includes('week'))
    ?.textContent;

describe('the Jobs page’s head', () => {
  it('says how many of the jobs read fit well, out of how many, from how many boards', async () => {
    await show(
      [onTwo, job(2), job(3)],
      { j1: 'Tidal modelling', j2: 'Tidal charts', j3: 'Sonar mapping' },
      fitOf(),
    );
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Jobs');
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs2 fit you well.Of 3 jobs from 2 boards, each scored out of 100 for your profile.',
      );
    // The word on the highlighter.
    expect(getComputedStyle(head().getByText('well.').element()).backgroundColor).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
  });

  it('counts only the jobs with a posting to read, and names the profile where more than one is kept', async () => {
    await show(
      [onTwo, job(2), job(3)],
      { j1: 'Tidal modelling', j2: 'Sonar mapping' },
      fitOf('Deck officer'),
    );
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs1 fits you well.Of the 2 jobs from 2 boards with a posting to read, each scored out ' +
          'of 100 for your Deck officer profile.',
      );
  });

  it('says how many are scored so far, while the scores of some are to come', async () => {
    const showSoFar = (kept: Record<string, string>, countries?: string) =>
      show([job(1), job(2), job(3)], kept, fitOf(), undefined, undefined, countries, true);
    await showSoFar({ j1: 'Tidal modelling', j2: 'Sonar mapping' });
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs1 fits you well.Of the 2 jobs from 1 board scored so far, each out of 100 for your ' +
          'profile.',
      );
    root?.unmount();
    await showSoFar({ j1: 'Tidal modelling' }, 'Norway');
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs1 fits you well.Of the 1 job scored so far, in Norway, and from your feed, out of 100 ' +
          'for your profile.',
      );
    root?.unmount();
    await showSoFar({ j1: 'Sonar mapping', j2: 'Sonar charts' });
    await expect
      .element(head())
      .toMatchTextContent(/None of the 2 scored so far fits your profile well yet\.$/);
    root?.unmount();
    // Nothing's different once every one there is has its score.
    await showSoFar({ j1: 'Tidal modelling', j2: 'Sonar mapping', j3: 'Sonar charts' });
    await expect
      .element(head())
      .toMatchTextContent(/Of 3 jobs from 1 board, each scored out of 100 for your profile\./);
  });

  it('says what was found where none fits well yet, and where to add employers in their field', async () => {
    await show([job(1), job(2)], { j1: 'Sonar mapping', j2: 'Sonar charts' }, fitOf());
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs2 jobs found.From 1 board. None fits your profile well yet. Add employers in your ' +
          'field under Job feed in Settings.',
      );
    // What was found is on the highlighter, not that none fits.
    expect(getComputedStyle(head().getByText('found.').element()).backgroundColor).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
    await expect
      .element(head().getByRole('link', { name: 'Settings' }))
      .toHaveAttribute('href', '#/settings/jobs?focus=feed');
  });

  it('says which were read where some have no posting and none fits well, naming the profile', async () => {
    await show(
      [onTwo, job(2), job(3)],
      { j1: 'Sonar mapping', j2: 'Sonar charts' },
      fitOf('Deck officer'),
    );
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs3 jobs found.From 2 boards. None of the 2 with a posting to read fits your Deck ' +
          'officer profile well yet. Add employers in your field under Job feed in Settings.',
      );
  });

  it('says what was found and that none is scored where no job has a posting to read', async () => {
    await show([job(1), job(2)], {}, fitOf());
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs2 jobs found.From 1 board. None has a posting to read, so none is scored yet.',
      );
    expect(head().getByRole('link').elements()).toHaveLength(0);
  });

  it('says which countries they’re in, where some were chosen, and the feed only where it has some', async () => {
    await show([job(1)], {}, undefined, undefined, undefined, 'Sweden and Norway');
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs1 job found.In Sweden and Norway, and from your feed. Add your resume to see how each ' +
          'one fits you.',
      );
    root?.unmount();
    const onBoard = { ...job(2), onBoard: true };
    await show([onBoard], {}, fitOf(), undefined, undefined, 'Norway');
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs1 job found.In Norway. It has no posting to read, so it isn’t scored yet.',
      );
  });

  it('starts no line with the comma or stop after the countries, however wide it is', async () => {
    const button = createElement(Button, null, 'Germany and the United States');
    /** Its lines' tops: where the countries end, and the mark after them. */
    const ends = () => {
      const countries = head().getByRole('button').element();
      const mark = countries.closest('p')?.querySelector('span:has(button)')?.lastChild;
      if (!mark) throw new Error('Nothing is after them.');
      const range = document.createRange();
      range.selectNodeContents(mark);
      const { bottom } = range.getBoundingClientRect();
      return { countries: countries.getBoundingClientRect().bottom, mark: bottom };
    };
    for (const jobs of [[job(1)], [{ ...job(2), onBoard: true }]]) {
      await show(jobs, {}, undefined, undefined, undefined, button);
      await expect.element(head().getByRole('button')).toBeVisible();
      const host = document.body.lastElementChild;
      if (!(host instanceof HTMLElement)) throw new Error('It isn’t drawn.');
      for (let width = 300; width <= 700; width += 4) {
        host.style.width = `${String(width)}px`;
        const { countries, mark } = ends();
        expect(Math.abs(countries - mark)).toBeLessThan(8);
      }
      root?.unmount();
      host.remove();
    }
  });

  it('says how many were found, and to add a resume, with no profile to measure', async () => {
    await show([onTwo, job(2), job(3)], {}, undefined);
    await expect
      .element(head())
      .toHaveTextContent(
        'Jobs3 jobs found.From 2 boards. Add your resume to see how each one fits you.',
      );
    await expect
      .element(head().getByRole('link', { name: 'Add your resume' }))
      .toHaveAttribute('href', 'https://setup.example/#/resume');
  });

  it('is a band, scored or not, with its search under its words and across it', async () => {
    for (const fit of [fitOf(), undefined]) {
      await show([onTwo, job(2)], { j1: 'Tidal modelling' }, fit);
      await expect.element(head()).toMatchTextContent(/found\.|well\./u);
      const band = head().element();
      expect(band.hasAttribute('data-band')).toBe(true);

      const line = head()
        .getByText(/found\.|well\./u)
        .element()
        .getBoundingClientRect();
      const search = page.getByRole('search').element().getBoundingClientRect();
      expect(search.top).toBeGreaterThan(line.bottom);
      const inside = band.clientWidth - 2 * Number.parseFloat(getComputedStyle(band).paddingLeft);
      expect(search.width).toBeCloseTo(inside, 0);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('holds the line’s place until every job is worked out, what came since coming with it', async () => {
    const jobs = [job(1), job(2)];
    const scores = new FitScores(fitOf().of, postingsOf({ j1: 'Tidal modelling' }));
    // One asked for, as a row on screen would be; the other not yet.
    await scores.ask(jobs.slice(0, 1));
    const host = document.createElement('div');
    document.body.append(host);
    const its = (root = createRoot(host));
    const since: SinceWords = { when: 'Since Monday:', parts: [{ words: '3 new jobs' }] };
    const draw = async () => {
      const all = await allOf(jobs, scores);
      const read = { all, fit: fitOf(), tally: all.tally, resumeVisit: '', since };
      flushSync(() => {
        its.render(createElement(JobsHead, read));
      });
    };
    await draw();
    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(head().element().textContent).toBe('Jobs');

    await scores.askAll(jobs);
    await draw();
    await expect
      .element(head())
      .toMatchTextContent(/^Jobs1 fits you well\..*Since Monday: 3 new jobs\.$/u);
  });

  it('says how many were ever sent and the week’s under its sentence, with the goal’s bar', async () => {
    const kept = { j1: 'Tidal modelling', j2: 'Sonar mapping' };
    await show([onTwo, job(2)], kept, fitOf(), { sent: 2, total: 14, goal: 5 });
    await expect.element(head().getByText('2 of 5 this week', { exact: true })).toBeVisible();
    expect(said()).toBe('14 sent so far, 2 of 5 this week');
    expect(segments()).toEqual(['done', 'done', 'upcoming', 'upcoming', 'upcoming']);
    // Under the sentence, not in it.
    const sentence = head()
      .getByText(/^Of 2 jobs/)
      .element();
    const week = head().getByText('2 of 5 this week').element();
    expect(week.getBoundingClientRect().top).toBeGreaterThan(
      sentence.getBoundingClientRect().bottom,
    );
  });

  it('has them at its end where there’s room, how many as a figure, and is as tall without', async () => {
    onTestFinished(() => page.viewport(414, 896));
    await page.viewport(1280, 900);
    const kept = { j1: 'Tidal modelling', j2: 'Sonar mapping' };
    const days = { sent: [0, 0, 0, 0, 0, 0, 0], today: 2, firstDay: 1 };
    await show([onTwo, job(2)], kept, fitOf());
    await expect.element(head().getByText(/^Of 2 jobs/u)).toBeVisible();
    const tall = head().element().getBoundingClientRect().height;
    root?.unmount();
    document.body.replaceChildren();

    await show([onTwo, job(2)], kept, fitOf(), { sent: 0, total: 14, goal: null, days });
    const now = head().getByText('none yet this week', { exact: true });
    await expect.element(now).toBeVisible();
    expect(head().element().getBoundingClientRect().height).toBe(tall);
    const box = (words: string | RegExp) =>
      head().getByText(words, { exact: true }).element().getBoundingClientRect();
    // Beside the sentence, over the search: how many, the days, then the week.
    const [figure, week] = [box('14'), box('none yet this week')];
    const bar = head().element().querySelector('[data-state]')?.getBoundingClientRect();
    if (bar === undefined) throw new Error('No days.');
    expect(figure.left).toBeGreaterThan(box(/^Of 2 jobs/u).right);
    expect(bar.top).toBeGreaterThanOrEqual(figure.bottom);
    expect(week.top).toBeGreaterThanOrEqual(bar.bottom);
    expect([bar.left, week.left].map(Math.round)).toEqual(
      [figure.left, figure.left].map(Math.round),
    );
    const search = head().getByRole('search').element().getBoundingClientRect();
    expect(search.top).toBeGreaterThanOrEqual(week.bottom);
    // On a line of its own it starts one, and it's still heard as it's written.
    expect(getComputedStyle(now.element(), '::first-letter').textTransform).toBe('uppercase');
    expect(said()).toBe('14 sent so far, none yet this week');
  });

  it('says what came since the last visit on a line under its sentence, scored or not', async () => {
    const since: SinceWords = {
      when: 'Since yesterday:',
      parts: [
        { words: '14 new jobs' },
        { words: '2 sent from your queue', to: 'applications' },
        { words: '1 interview found', to: 'interviews' },
      ],
    };
    const kept = { j1: 'Tidal modelling', j2: 'Sonar mapping' };
    for (const fit of [fitOf(), undefined]) {
      await show([onTwo, job(2)], kept, fit, { sent: 0, total: 0, goal: 5 }, since);
      const lead = head().getByText('Since yesterday:', { exact: true });
      await expect.element(lead).toBeVisible();
      const line = lead.element().parentElement;
      if (line === null) throw new Error('No line.');
      expect(line.tagName).toBe('P');
      expect(line.textContent).toBe(
        'Since yesterday: 14 new jobs, 2 sent from your queue, 1 interview found.',
      );
      // A line of its own, under the sentence and over the week.
      const sentence = head()
        .getByText(/^(Of 2 jobs|From 2 boards)/u)
        .element();
      const week = head().getByText('0 of 5 sent this week').element();
      const at = line.getBoundingClientRect();
      expect(at.top).toBeGreaterThanOrEqual(sentence.getBoundingClientRect().bottom);
      expect(week.getBoundingClientRect().top).toBeGreaterThanOrEqual(at.bottom);
      // Its lead-in muted, the rest in the ground's text.
      expect(lead.element().hasAttribute('data-lead')).toBe(true);
      expect(getComputedStyle(lead.element()).color).not.toBe(getComputedStyle(line).color);
      const links = [...line.querySelectorAll('a')].map((link) => [
        link.textContent,
        link.getAttribute('href'),
      ]);
      expect(links).toEqual([
        ['2 sent from your queue', '#/applications'],
        ['1 interview found', '#/interviews'],
      ]);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('says none has gone yet where none was sent, and with no goal draws the week’s days', async () => {
    await show([job(2)], {}, undefined, {
      sent: 0,
      total: 0,
      goal: null,
      days: { sent: [0, 0, 0, 0, 0, 0, 0], today: 2, firstDay: 1 },
    });
    await expect
      .element(head().getByText('None sent yet this week', { exact: true }))
      .toBeVisible();
    expect(segments()).toEqual(Array.from({ length: 7 }, () => 'upcoming'));
    expect(head().element().querySelector('[data-today]')?.textContent).toBe('W');
  });
});
