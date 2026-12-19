import { describe, expect, it } from 'vitest';
import { followAgent, noticeOf, type Notice } from './agent-notice';
import type { AgentPanel, AgentShown } from './agent-panel';

/* The agent's run, told when it needs the person or ends, so they needn't watch it (SPEC 4.9). */

const TITLE = 'Harbour Pilot at Practice Studio';
const ended = (ending: Extract<AgentShown['state'], { is: 'ended' }>['ending']): AgentShown => ({
  title: TITLE,
  state: { is: 'ended', ending, lines: [] },
});

describe('what the person is told as the agent’s run stops', () => {
  it('says how it ended, under the application’s name', () => {
    expect(noticeOf(ended({ why: 'paused', pause: { why: 'bot-check' } }))).toEqual({
      title: TITLE,
      message: 'There’s a check on the page only you can do. Do it, then carry on.',
    });
    const slowDown = {
      words: 'Anthropic asked fillfree to slow down. Try again in a minute.',
      code: 'E204',
    };
    // A notification carries no code: a press on it opens the panel, where the code is.
    expect(
      noticeOf({
        title: '',
        state: { is: 'failed', kind: 'rate-limit', said: slowDown, lines: [] },
      }),
    ).toEqual({ title: 'Your application', message: slowDown.words });
    expect(noticeOf(ended({ why: 'sent' }))?.message).toBe('Sent. The page said it went through.');
  });

  it('tells nothing of a run the person stopped, one under way, or one with no AI to start', () => {
    expect(noticeOf(ended({ why: 'cancelled' }))).toBeUndefined();
    expect(noticeOf({ title: TITLE, state: { is: 'working', lines: [] } })).toBeUndefined();
    expect(
      noticeOf({ title: TITLE, state: { is: 'no-ai', why: 'none-connected' } }),
    ).toBeUndefined();
  });

  it('cuts a long name to one short line', () => {
    const long = `${'Senior Harbour Pilot, Northern Routes '.repeat(4)}\nOslo`;

    const notice = noticeOf({ ...ended({ why: 'budget' }), title: long });

    expect(notice?.title).toMatch(/^Senior Harbour Pilot, Northern Routes .*…$/);
    expect(notice?.title.length).toBeLessThanOrEqual(60);
  });
});

describe('following the agent’s run', () => {
  /** A stand-in for the agent's run in the panel, showing what the test says. */
  function run() {
    let shown: AgentShown = { title: '', state: { is: 'ready' } };
    const listeners = new Set<() => void>();
    const agent = {
      shown: () => shown,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      apply: () => undefined,
      again: () => undefined,
      carryOn: () => undefined,
      stop: () => undefined,
      notAllowed: () => undefined,
      back: () => undefined,
      asked: () => undefined,
      show: () => Promise.resolve(false),
      put: () => undefined,
      tookOut: () => undefined,
    } satisfies AgentPanel;
    const show = (next: AgentShown) => {
      shown = next;
      for (const listener of listeners) listener();
    };
    return { agent, show, listening: () => listeners.size };
  }

  it('tells once and marks the icon as a run stops by itself, and takes the mark off as it starts again', () => {
    const { agent, show } = run();
    const told: (Notice | boolean)[] = [];
    followAgent(agent, { notify: (notice) => told.push(notice), mark: (on) => told.push(on) });

    show({ title: TITLE, state: { is: 'starting' } });
    show({ title: TITLE, state: { is: 'working', lines: [] } });
    show({ title: TITLE, state: { is: 'working', lines: [] } });
    show(ended({ why: 'paused', pause: { why: 'account' } }));
    // The same ending heard again tells nothing more.
    show(ended({ why: 'paused', pause: { why: 'account' } }));
    show({ title: TITLE, state: { is: 'starting' } });
    show({ title: TITLE, state: { is: 'working', lines: [] } });
    show(ended({ why: 'cancelled' }));
    show({ title: '', state: { is: 'ready' } });

    expect(told).toEqual([
      // The panel opening takes any mark off, then the run starting does so again.
      false,
      false,
      {
        title: TITLE,
        message: 'This site wants you to sign in or make an account. That’s yours to do.',
      },
      true,
      false,
      false,
    ]);
  });

  it('stops following when told', () => {
    const { agent, show, listening } = run();
    const told: unknown[] = [];

    const stop = followAgent(agent, {
      notify: (notice) => told.push(notice),
      mark: () => undefined,
    });
    stop();
    show(ended({ why: 'budget' }));

    expect(told).toEqual([]);
    expect(listening()).toBe(0);
  });

  it('takes a mark left from a run before off as a panel opens, whatever the run it holds', () => {
    const { agent } = run();
    const marks: boolean[] = [];

    followAgent(agent, { notify: () => undefined, mark: (on) => marks.push(on) });

    expect(marks).toEqual([false]);
  });
});
