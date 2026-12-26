import { describe, expect, it } from 'vitest';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import type { AgentElement } from '../agent/action';
import { PAGE_MOST, type AgentPage } from '../agent/loop';
import type { Policy } from '../agent/policy';
import { ProviderError, type ProviderErrorKind } from '../ai/errors';
import type { AgentServices, AgentState } from '../app/panel/agent-run';
import { failedSaid } from '../app/panel/agent-words';
import { AtCap } from './cap';
import { ASSESSMENTS_MOST, QueueItem, TOLD_MOST } from './item';
import { outcomeOf, runQueued, type Learned, type QueueOutcome, type Theirs } from './queue-run';

/** A run whose AI, an Anthropic key, failed so. */
const failed = (kind: ProviderErrorKind): AgentState => ({
  is: 'failed',
  kind,
  said: failedSaid(new ProviderError(kind, 'It failed.'), { kind: 'anthropic' }),
  lines: [],
});

/* One application's run in the agent's queue, on a made-up page and a scripted model. */

const ADDRESS = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const AUTO: Policy = { mode: 'auto-submit', dailyCap: 10, sentToday: 0 };
const step = (action: object): ScriptStep => ({ value: { step: action } });

const queued = (over: Partial<QueueItem> = {}) =>
  QueueItem.parse({
    id: 'q1',
    createdAt: 1,
    updatedAt: 1,
    address: ADDRESS,
    title: 'Fleet Planner',
    state: 'running',
    tabId: 7,
    windowId: 3,
    ...over,
  });

/**
 * A made-up application: an open question, holding a draft code wouldn't have written where
 * `newWords`, and its submit button. What's pressed goes into `log`.
 */
function application(
  log: string[],
  {
    newWords = false,
    sent = 'sent' as const,
  }: { newWords?: boolean; sent?: 'sent' | 'unknown' } = {},
): AgentPage {
  return {
    read: () =>
      Promise.resolve({
        address: ADDRESS,
        elements: [
          {
            id: 'e2',
            role: 'longText',
            label: 'Why Northwind?',
            ...(newWords ? { value: 'The routes.', newWords: true } : {}),
          },
          { id: 'e9', role: 'button', label: 'Submit application', submits: true },
        ],
      }),
    codeFirst: () => Promise.resolve(0),
    click: (id) => {
      log.push(`pressed ${id}`);
      return Promise.resolve({ done: true });
    },
    fill: () => Promise.resolve({ done: true }),
    scroll: () => Promise.resolve({ done: true }),
    goTo: () => Promise.resolve({ done: true }),
    sent: () => Promise.resolve(sent),
  };
}

/** The run's services on that page, in auto-submit, with each request to the model logged. */
function services(steps: ScriptStep[], page: AgentPage, log: string[]) {
  const model = scriptedProvider(steps);
  const given: AgentServices = {
    route: () =>
      Promise.resolve({
        ok: true,
        provider: {
          ...model,
          structured: (request) => {
            log.push('asked the model');
            return model.structured(request);
          },
        },
      }),
    answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
    page: () => page,
    mayUse: () => Promise.resolve(true),
    policy: () => Promise.resolve(AUTO),
  };
  return { given, model };
}

/** Keeps what the run learns in `log`, as the row would, and what's still theirs in `row`. */
const learnedIn = (log: string[], row: Theirs = {}): Learned => ({
  newWords: () => Promise.resolve(log.push('kept: new words')),
  pressing: () => Promise.resolve(log.push('kept: a submit pressed')),
  theirs: (what) => Promise.resolve(Object.assign(row, what)),
});

describe('one application’s run in the queue', () => {
  it('keeps that a page held new words before the model is asked about it, once', async () => {
    const log: string[] = [];
    const page = application(log, { newWords: true });
    const { given } = services(
      [step({ action: 'scroll', direction: 'down' }), step({ action: 'stop', reason: 'Done.' })],
      page,
      log,
    );

    const outcome = await runQueued(queued(), given, learnedIn(log));

    expect(log).toEqual(['kept: new words', 'asked the model', 'asked the model']);
    expect(outcome).toEqual({ state: 'paused', why: 'ready-to-submit' });
  });

  it('keeps new words no read shows: as the run is over, and before its model is asked again', async () => {
    const fill = step({ action: 'fill', id: 'e2', value: 'The routes.' });
    // Stopped as its AI's answer goes in, before the page is read again.
    const log: string[] = [];
    const stop = new AbortController();
    const stopping: AgentPage = {
      ...application(log),
      fill: () => {
        stop.abort();
        return Promise.resolve({ done: true });
      },
    };
    const { given } = services([fill], stopping, log);

    const outcome = await runQueued(queued(), given, learnedIn(log), stop.signal);

    expect(outcome).toEqual({ state: 'paused', why: 'cancelled' });
    expect(log).toEqual(['asked the model', 'kept: new words']);

    // A form that goes on to its next step by itself as it's answered.
    log.length = 0;
    let onNext = false;
    const next: AgentElement = { id: 'e5', role: 'button', label: 'Next' };
    const page = application(log);
    const movingOn: AgentPage = {
      ...page,
      read: async () => ({
        ...(await page.read()),
        ...(onNext ? { elements: [next] } : {}),
      }),
      fill: () => {
        onNext = true;
        return Promise.resolve({ done: true });
      },
    };
    const moved = services(
      [fill, step({ action: 'click', id: 'e5' }), step({ action: 'stop', reason: 'Done.' })],
      movingOn,
      log,
    );

    await runQueued(queued(), moved.given, learnedIn(log));

    expect(log).toEqual([
      'asked the model',
      // The background can be stopped as the model is waited for, and the run carried on after.
      'kept: new words',
      'asked the model',
      'pressed e5',
      'asked the model',
    ]);
  });

  it('keeps a submit as pressed before pressing it, and never runs that application again', async () => {
    const log: string[] = [];
    const first = services([step({ action: 'click', id: 'e9' })], application(log), log);

    const outcome = await runQueued(queued(), first.given, learnedIn(log));

    expect(log).toEqual(['asked the model', 'kept: a submit pressed', 'pressed e9']);
    expect(outcome).toEqual({ state: 'ended', why: 'sent' });

    // Carried on after the background slept, with the press kept: nothing is asked or pressed.
    log.length = 0;
    const again = services([step({ action: 'click', id: 'e9' })], application(log), log);
    expect(await runQueued(queued({ pressedAt: 5 }), again.given, learnedIn(log))).toEqual({
      state: 'paused',
      why: 'submit-unclear',
    });
    expect(log).toEqual([]);
    expect(again.model.requests).toHaveLength(0);
  });

  it('presses nothing where the press can’t be kept, and says it stopped before the submit', async () => {
    const log: string[] = [];
    const { given } = services(
      [step({ action: 'click', id: 'e9' })],
      application(log, { sent: 'unknown' }),
      log,
    );

    const outcome = await runQueued(queued(), given, {
      ...learnedIn(log),
      pressing: () => Promise.reject(new Error('The queue could not be written.')),
    });

    // Not `submit-unclear`, which would tell the person it may have gone.
    expect(log).toEqual(['asked the model']);
    expect(outcome).toEqual({ state: 'paused', why: 'stopped-before-submit' });
  });

  it('presses nothing where the day’s cap is reached by then, and leaves it ready for the person', async () => {
    const log: string[] = [];
    const { given } = services(
      [step({ action: 'click', id: 'e9' })],
      application(log, { sent: 'unknown' }),
      log,
    );

    const outcome = await runQueued(queued(), given, {
      ...learnedIn(log),
      pressing: () => Promise.reject(new AtCap('The cap is reached.')),
    });

    expect(log).toEqual(['asked the model']);
    expect(outcome).toEqual({ state: 'paused', why: 'daily-cap' });
  });

  it('stops at once with the queue, asking and pressing nothing', async () => {
    const log: string[] = [];
    const { given, model } = services([step({ action: 'click', id: 'e9' })], application(log), log);
    const stop = new AbortController();
    stop.abort();

    const outcome = await runQueued(queued(), given, learnedIn(log), stop.signal);

    expect(outcome).toEqual({ state: 'paused', why: 'cancelled' });
    expect(model.requests).toHaveLength(0);
    expect(log).toEqual([]);
  });

  it('carried on, goes by the new words its row kept, though this page shows none', async () => {
    const log: string[] = [];
    const { given } = services([step({ action: 'click', id: 'e9' })], application(log), log);

    const outcome = await runQueued(queued({ newWords: true }), given, learnedIn(log));

    // Auto-submit holds it for the person, as the side panel's run does.
    expect(outcome).toEqual({ state: 'paused', why: 'ready-to-submit' });
    expect(log).toEqual(['asked the model']);
  });

  it('stops for what nothing asked before the start, keeping it on its row; carried on, answers it', async () => {
    const log: string[] = [];
    const onPage: AgentPage = {
      ...application(log),
      stopsFor: () => Promise.resolve([{ id: 'e2', words: 'Why Northwind?' }]),
    };
    const first = services([], onPage, log);
    const row: Theirs = {};

    const stopped = await runQueued(queued(), first.given, learnedIn(log, row));

    expect(stopped).toEqual({
      state: 'paused',
      why: 'asked',
      question: 'Why Northwind?',
      askedOf: ['Why Northwind?'],
    });
    expect(row).toEqual({ unreadOf: ['Why Northwind?'] });
    expect(log).toEqual([]);
    // Carried on with what its row kept: the model is asked, and writes it as the run goes on. Left
    // empty by both, the row says so, and it's ready for the person's own submit.
    const next = services([step({ action: 'stop', reason: 'Done.' })], onPage, log);
    const carried = await runQueued(
      queued({ askedOf: stopped.askedOf ?? [], ...row }),
      next.given,
      learnedIn(log, row),
    );
    expect(log).toEqual(['asked the model']);
    expect(carried).toEqual({
      state: 'paused',
      why: 'ready-to-submit',
      question: 'Why Northwind?',
    });
    expect(row).toEqual({ leftOf: ['Why Northwind?'], unreadOf: [] });
  });

  it('knows a later step’s “Apply” for the submit, by what its row kept of the first', async () => {
    const log: string[] = [];
    const on = (...elements: AgentElement[]): AgentPage => ({
      ...application(log),
      read: () => Promise.resolve({ address: ADDRESS, elements }),
    });
    const NAME: AgentElement = {
      id: 'e1',
      role: 'text',
      label: 'First name',
      value: 'Alex',
      came: { from: 'profile' },
    };
    // More of them than a row can hold.
    const more = Array.from({ length: TOLD_MOST }, (_, at): AgentElement => {
      const number = String(at);
      return { id: `e2${number}`, role: 'text', label: `Question ${number}` };
    });
    const row: Theirs = {};
    const first = services([step({ action: 'stop', reason: 'Done.' })], on(NAME, ...more), log);
    await runQueued(queued(), first.given, learnedIn(log, row));
    expect(row).toEqual({ begunOf: more.map(({ label }) => label) });

    const press = step({ action: 'click', id: 'e9' });
    const last = services([press], on({ id: 'e9', role: 'button', label: 'Apply' }), log);
    await runQueued(queued(row), last.given, learnedIn(log, row));
    // Kept as pressed before it is, so it's never pressed again, and asked whether it went.
    expect(log.slice(1)).toEqual(['asked the model', 'kept: a submit pressed', 'pressed e9']);
  });

  it('leaves the submit to them where they went on by hand from a step they were asked on', async () => {
    const log: string[] = [];
    const words = 'Which days can you work?';
    const run = services([step({ action: 'click', id: 'e9' })], application(log), log);

    // It may be answered or not: the row names nothing, and is left as it was for the run after.
    const row: Theirs = {};
    expect(
      await runQueued(
        queued({ askedOf: [words], unreadOf: [words] }),
        run.given,
        learnedIn(log, row),
      ),
    ).toEqual({ state: 'paused', why: 'ready-to-submit' });
    expect(row).toEqual({});
    expect(log).toEqual(['asked the model']);
  });

  it('names what its row says they left empty on a step gone by', async () => {
    const log: string[] = [];
    const words = 'Which days can you work?';
    const row = { askedOf: [words], leftOf: [words] };
    const run = services([step({ action: 'click', id: 'e9' })], application(log), log);

    expect(await runQueued(queued(row), run.given, learnedIn(log))).toEqual({
      state: 'paused',
      why: 'ready-to-submit',
      question: words,
    });
  });

  it.each(['rate-limit', 'quota'] as const)(
    'keeps what it went past before the press that did, and where it runs on by itself: %s',
    async (kind) => {
      const words = 'Do you have a work permit?';
      const log: string[] = [];
      const row: Theirs = {};
      const last = application(log);
      let gone = false;
      const steps: AgentPage = {
        ...last,
        read: () =>
          gone
            ? last.read()
            : Promise.resolve({
                address: ADDRESS,
                elements: [
                  { id: 'e3', role: 'choice', label: words, guarded: true, theirs: true },
                  { id: 'e8', role: 'button', label: 'Next' },
                ],
              }),
        click: (id) => {
          // The background can be stopped from here on: the row has it already.
          if (id === 'e8') expect(row).toEqual({ unreadOf: [words] });
          gone = true;
          return last.click(id);
        },
      };
      const next = step({ action: 'click', id: 'e8' });
      const limited = services([next, { error: new ProviderError(kind, 'No.') }], steps, log);

      const outcome = await runQueued(queued(), limited.given, learnedIn(log, row));
      expect(outcome.state).toBe(kind === 'quota' ? 'out' : 'later');

      // Run on where the page is now, the submit is theirs.
      const on = services([step({ action: 'click', id: 'e9' })], steps, log);
      expect(await runQueued(queued(row), on.given, learnedIn(log, row))).toEqual({
        state: 'paused',
        why: 'ready-to-submit',
      });
      expect(log).not.toContain('kept: a submit pressed');
    },
  );

  describe('what’s theirs on its row', () => {
    const words = 'Do you have a work permit?';
    const NEXT = step({ action: 'click', id: 'e8' });
    const LIMITED = { error: new ProviderError('rate-limit', 'No.') };

    /** The last page, with that question on it till `answered`, and a button that adds to it. */
    const asking = (log: string[], answered: () => boolean = () => false): AgentPage => {
      const last = application(log);
      return {
        ...last,
        read: async () => {
          const shown = await last.read();
          const permit = { id: 'e3', role: 'choice', label: words, guarded: true };
          return {
            ...shown,
            elements: [
              answered() ? { ...permit, value: 'Yes' } : { ...permit, theirs: true },
              { id: 'e8', role: 'button', label: 'Add another' },
              ...shown.elements,
            ],
          };
        },
      };
    };

    it('is kept as the run ends, read since its last press or not', async () => {
      const log: string[] = [];
      const row: Theirs = {};
      const unpressed = services([LIMITED], asking(log), log);
      await runQueued(queued(), unpressed.given, learnedIn(log, row));
      expect(row).toEqual({ unreadOf: [words] });

      // Answered on the page meanwhile, it's nobody's again.
      const since: Theirs = {};
      const answered = () => log.includes('pressed e8');
      const pressed = services([NEXT, LIMITED], asking(log, answered), log);
      await runQueued(queued({ unreadOf: [] }), pressed.given, learnedIn(log, since));
      expect(since).toEqual({ unreadOf: [] });
    });

    it('is on it before its model is asked, or it isn’t', async () => {
      const log: string[] = [];
      const unwritten: Learned = {
        ...learnedIn(log),
        theirs: () => Promise.reject(new Error('The queue could not be written.')),
      };
      const run = services([NEXT, LIMITED], asking(log), log);
      await expect(runQueued(queued(), run.given, unwritten)).rejects.toThrow('not be written');
      expect(log).toEqual([]);
    });

    it('is never more than a row can hold, the latest kept', async () => {
      const log: string[] = [];
      const row: Theirs = {};
      const many = Array.from({ length: TOLD_MOST }, (_, index) => `Question ${String(index)}`);
      const kept = { askedOf: ['Why Northwind?'], leftOf: many, unreadOf: many };
      const run = services([LIMITED], asking(log), log);

      await runQueued(queued(kept), run.given, learnedIn(log, row));

      expect(row.leftOf).toEqual([...many.slice(1), 'Why Northwind?']);
      expect(row.unreadOf).toEqual([...many.slice(1), words]);
      expect(() => queued(row)).not.toThrow();
    });
  });

  it('stops for an assessment before its model is asked, keeping it on its row; carried on, goes past it (SPEC 2.4)', async () => {
    const log: string[] = [];
    const page = application(log);
    const label = 'How would you design a rate limiter?';
    const onPage: AgentPage = {
      ...page,
      read: async () => {
        const shown = await page.read();
        return {
          ...shown,
          elements: [
            ...shown.elements,
            { id: 'e4', role: 'longText', label, guarded: true, theirs: true, assessment: true },
          ],
          assessments: [{ assessment: 'test', label }],
        };
      },
    };
    const first = services([], onPage, log);
    const row: Theirs = {};

    const stopped = await runQueued(queued(), first.given, learnedIn(log, row));

    expect(stopped).toEqual({
      state: 'paused',
      why: 'assessment',
      assessments: ['test'],
      toldOf: [`test|${label}`],
    });
    expect(row).toEqual({ unreadOf: [label] });
    expect(log).toEqual([]);
    // Carried on with what its row kept: the model is asked, shown none of the test's words, and
    // the submit is the person's, with the question they left named.
    const next = services([step({ action: 'click', id: 'e9' })], onPage, log);
    const carried = await runQueued(
      queued({ toldOf: stopped.toldOf ?? [], ...row }),
      next.given,
      learnedIn(log, row),
    );
    expect(carried).toEqual({
      state: 'paused',
      why: 'ready-to-submit',
      question: label,
    });
    expect(row).toEqual({ leftOf: [label], unreadOf: [] });
    expect(log).toEqual(['asked the model']);
    expect(JSON.stringify(next.model.requests)).not.toContain('rate limiter');
  });

  it('keeps the latest it stopped for, all of the page it stopped on, and carried on goes past them', async () => {
    const log: string[] = [];
    const page = application(log);
    // The last asked at length, as a brief can be.
    const many = Array.from({ length: 30 }, (_, index) => ({
      assessment: 'timed' as const,
      label: `Timed task ${String(index + 1)}${index === 29 ? ' and more'.repeat(80) : ''}`,
    }));
    const onPage: AgentPage = {
      ...page,
      read: async () => ({ ...(await page.read()), assessments: many }),
    };
    const before = Array.from(
      { length: TOLD_MOST },
      (_, index) => `test|Question ${String(index)}`,
    );

    const stopped = await runQueued(
      queued({ toldOf: before }),
      services([], onPage, log).given,
      learnedIn(log),
    );
    const done = step({ action: 'stop', reason: 'Done.' });
    const carried = await runQueued(
      queued({ toldOf: stopped.toldOf ?? [] }),
      services([done], onPage, log).given,
      learnedIn(log),
    );

    // The row's own schema takes what it keeps, so the pause is kept.
    expect(QueueItem.shape.assessments.parse(stopped.assessments)).toHaveLength(30);
    const told = QueueItem.shape.toldOf.parse(stopped.toldOf) ?? [];
    expect(told).toHaveLength(TOLD_MOST);
    expect(told.at(-1)).toMatch(/^timed\|Timed task 30 and more/);
    expect(told.slice(-30).every((each) => each.startsWith('timed|'))).toBe(true);
    expect(told).not.toContain('test|Question 0');
    expect(carried).toEqual({ state: 'paused', why: 'ready-to-submit' });
    expect(log).toEqual(['asked the model']);
  });

  it('goes back to a page it stopped on, with one more there, and carried on goes past it', async () => {
    const log: string[] = [];
    const page = application(log);
    const step1 = Array.from({ length: 41 }, (_, index) => ({
      assessment: 'test' as const,
      label: `Step one, question ${String(index + 1)}`,
    }));
    // The new one asked twice, as a page can.
    const onPage: AgentPage = {
      ...page,
      read: async () => ({ ...(await page.read()), assessments: [...step1, ...step1.slice(-1)] }),
    };
    // A full row: the step's first 40, told of when it stopped there, then later steps'.
    const before = [
      ...step1.slice(0, 40).map(({ label }) => `test|${label}`),
      ...Array.from({ length: TOLD_MOST - 40 }, (_, index) => `test|Step two, ${String(index)}`),
    ];

    const stopped = await runQueued(
      queued({ toldOf: before }),
      services([], onPage, log).given,
      learnedIn(log),
    );
    const done = step({ action: 'stop', reason: 'Done.' });
    const carried = await runQueued(
      queued({ toldOf: stopped.toldOf ?? [] }),
      services([done], onPage, log).given,
      learnedIn(log),
    );

    // Stopped once, for the one it hadn't told of, with all of the step kept last.
    expect(stopped).toMatchObject({ why: 'assessment', assessments: ['test', 'test'] });
    const told = stopped.toldOf ?? [];
    expect(told.slice(-41)).toEqual(step1.map(({ label }) => `test|${label}`));
    expect(new Set(told).size).toBe(told.length);
    expect(carried).toEqual({ state: 'paused', why: 'ready-to-submit' });
    expect(log).toEqual(['asked the model']);
  });

  it('remembers a page of more than it keeps one by one by its address, and carried on goes past them all', async () => {
    const log: string[] = [];
    const page = application(log);
    const many = Array.from({ length: ASSESSMENTS_MOST + 1 }, (_, index) => ({
      assessment: 'test' as const,
      label: `Question ${String(index + 1)}: what is ${String(index)} plus one?`,
    }));
    const onPage: AgentPage = {
      ...page,
      read: async () => ({ ...(await page.read()), assessments: many }),
    };

    const stopped = await runQueued(queued(), services([], onPage, log).given, learnedIn(log));
    const done = step({ action: 'stop', reason: 'Done.' });
    const carried = await runQueued(
      queued({ toldOf: stopped.toldOf ?? [] }),
      services([done], onPage, log).given,
      learnedIn(log),
    );

    // The row keeps all of what it stopped on, as the run remembers one page by its address once
    // there are more on it than the row keeps.
    expect(PAGE_MOST).toBeLessThanOrEqual(TOLD_MOST);
    expect(QueueItem.shape.assessments.parse(stopped.assessments)).toHaveLength(ASSESSMENTS_MOST);
    expect(QueueItem.shape.toldOf.parse(stopped.toldOf)).toEqual([`*|${ADDRESS}`]);
    expect(carried).toEqual({ state: 'paused', why: 'ready-to-submit' });
    expect(log).toEqual(['asked the model']);
  });

  it('tells how each way a run ends stands in the queue', () => {
    const action = { action: 'click', id: 'e9' } as const;
    const ended = (ending: Extract<AgentState, { is: 'ended' }>['ending']): AgentState => ({
      is: 'ended',
      ending,
      lines: [],
    });
    const cases: [AgentState, QueueOutcome][] = [
      [ended({ why: 'sent' }), { state: 'ended', why: 'sent' }],
      [ended({ why: 'refused', reason: 'LinkedIn.' }), { state: 'ended', why: 'refused' }],
      [
        ended({ why: 'paused', pause: { why: 'ready-to-submit', action } }),
        { state: 'paused', why: 'ready-to-submit' },
      ],
      [
        // What they were asked and left empty, as a stop's questions are kept: one with no words
        // of its own has some a row can keep.
        ended({
          why: 'paused',
          pause: {
            why: 'ready-to-submit',
            action,
            left: [
              { id: 'e4', words: 'Office' },
              { id: 'e5', words: 'Start date' },
            ],
          },
        }),
        { state: 'paused', why: 'ready-to-submit', question: 'Office', questions: 2 },
      ],
      [
        ended({
          why: 'paused',
          pause: { why: 'ready-to-submit', action, left: [{ id: 'e4', words: '' }] },
        }),
        { state: 'paused', why: 'ready-to-submit', question: 'A question with no words' },
      ],
      [
        ended({ why: 'paused', pause: { why: 'bot-check' } }),
        { state: 'paused', why: 'bot-check' },
      ],
      [
        ended({
          why: 'paused',
          pause: {
            why: 'site-access',
            host: 'careers.northwind.example',
            url: 'https://careers.northwind.example/apply/7',
          },
        }),
        { state: 'paused', why: 'site-access', site: 'https://careers.northwind.example/apply/7' },
      ],
      [
        // Its AI's words, marked as its AI's.
        ended({ why: 'asked', ask: { said: 'Which office?' } }),
        { state: 'paused', why: 'asked', question: 'Which office?', byAi: true },
      ],
      [
        // Its fields: the first, in the form's words, and how many, for its row to count.
        ended({
          why: 'asked',
          ask: {
            fields: [
              { id: 'e4', words: 'Office' },
              { id: 'e5', words: 'Start date' },
            ],
          },
        }),
        { state: 'paused', why: 'asked', question: 'Office', questions: 2 },
      ],
      [
        ended({ why: 'asked', ask: { fields: [{ id: 'e4', words: 'Office' }] } }),
        { state: 'paused', why: 'asked', question: 'Office' },
      ],
      [
        ended({
          why: 'paused',
          pause: {
            why: 'asks-no-ai',
            said: 'Please do not use AI.',
            company: 'Northwind',
            address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
          },
        }),
        {
          state: 'paused',
          why: 'asks-no-ai',
          noAi: { said: 'Please do not use AI.', company: 'Northwind' },
        },
      ],
      [
        ended({
          why: 'paused',
          pause: {
            why: 'asks-no-ai',
            said: 'Please do not use AI.',
            address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
          },
        }),
        { state: 'paused', why: 'asks-no-ai', noAi: { said: 'Please do not use AI.' } },
      ],
      // Where they chose to write their own at the company: theirs to finish, not asked again.
      [
        ended({
          why: 'paused',
          pause: {
            why: 'asks-no-ai',
            said: 'Please do not use AI.',
            company: 'Northwind',
            chose: 'myself',
            address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
          },
        }),
        {
          state: 'paused',
          why: 'own-answers',
          noAi: { said: 'Please do not use AI.', company: 'Northwind' },
        },
      ],
      [
        ended({
          why: 'paused',
          pause: {
            why: 'assessment',
            found: [
              { assessment: 'timed', label: 'Start the 30-minute test' },
              { assessment: 'recorded', label: 'Record your answer' },
            ],
          },
        }),
        { state: 'paused', why: 'assessment', assessments: ['timed', 'recorded'] },
      ],
      [ended({ why: 'stuck', reason: 'Loops.' }), { state: 'paused', why: 'stuck' }],
      [ended({ why: 'budget' }), { state: 'paused', why: 'budget' }],
      [
        { is: 'no-ai', why: 'none-connected' },
        { state: 'paused', why: 'no-ai' },
      ],
      // A failure keeps its code, as the side panel showed it: their AI's, or the run's own.
      [failed('auth'), { state: 'paused', why: 'ai-auth', code: 'E203' }],
      [
        {
          is: 'failed',
          kind: 'unknown',
          said: failedSaid(new Error('The tab closed.'), { kind: 'anthropic' }),
          lines: [],
        },
        { state: 'paused', why: 'ai-unknown', code: 'E308' },
      ],
      // A rate limit the AI layer's retries didn't get past slows the queue, and ends nothing.
      [failed('rate-limit'), { state: 'later', why: 'rate-limit' }],
      // A used-up allowance, as the route says before anything's asked, or the last free AI
      // refuses mid-run: out till one comes back, where it's a free one's (the runner asks).
      [
        { is: 'no-ai', why: 'all-spent' },
        { state: 'out', why: 'allowance' },
      ],
      [failed('quota'), { state: 'out', why: 'allowance', code: 'E207' }],
    ];
    expect(cases.map(([state]) => outcomeOf(state))).toEqual(cases.map(([, outcome]) => outcome));
  });

  it('cuts an employer’s long sentence and name at a word, to what the row keeps', () => {
    const said = `Please do not use AI. ${'We read every word you send to us. '.repeat(20)}`.trim();
    const company = `Northwind ${'Harbour '.repeat(30)}Ferries`;
    const outcome = outcomeOf({
      is: 'ended',
      ending: {
        why: 'paused',
        pause: { why: 'asks-no-ai', said, company, address: ADDRESS },
      },
      lines: [],
    });

    // The row's own schema takes it, so the pause is kept.
    const kept = QueueItem.shape.noAi.parse(outcome.noAi);
    for (const [cut, whole] of [
      [kept?.said ?? '', said],
      [kept?.company ?? '', company],
    ] as const) {
      expect(cut.endsWith('…')).toBe(true);
      const words = cut.slice(0, -1);
      // Whole words of the beginning, ending where a word does.
      expect(whole.startsWith(words)).toBe(true);
      expect(whole[words.length]).toBe(' ');
    }
  });
});
