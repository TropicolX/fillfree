import type { Action } from '../../agent/action';
import type { Remembered } from '../../agent/loop';
import type { SiteName } from '../../report/report';
import { agentRun, goalFor, type AgentServices, type AgentState } from './agent-run';

/*
 * The auto-apply agent's run as the side panel holds it: one at a time, for the
 * application beside the panel, from the person's press to their way back to the form.
 */

/** What the panel shows of the agent: where its run is, and the application it's for. */
export interface AgentShown {
  state: AgentState;
  /** The application's title, as the panel shows it. */
  title: string;
  /** The site it's on, as a report names it, where the page's address was known. */
  site?: SiteName;
}

/** The agent's run, as the side panel holds it. */
export interface AgentPanel {
  shown: () => AgentShown;
  subscribe: (listener: () => void) => () => void;
  /** Starts a run on the application in that tab, on that site, unless one is under way already. */
  apply: (tabId: number, title: string, site?: SiteName) => void;
  /** Starts the last run's application again. */
  again: () => void;
  /**
   * Goes on where the run stopped for the person: once they've done what only they can (a
   * check, an account, an email, a question), or, where it stopped for review, with their OK
   * on the step it stopped before.
   */
  carryOn: () => void;
  /** Stops the run at once. */
  stop: () => void;
  /** Back to the form, once the run is over. */
  back: () => void;
}

const READY: AgentShown = { state: { is: 'ready' }, title: '' };

/** The agent's run for the side panel, with the services for a run in a tab. */
export function agentPanel(
  servicesFor: (tabId: number, title: string) => AgentServices,
): AgentPanel {
  let shown = READY;
  let run: ReturnType<typeof agentRun> | undefined;
  let last: { tabId: number; title: string; site?: SiteName | undefined } | undefined;
  // What the runs in each tab remember, for the next run there, however the page is titled now
  // and wherever the person went between. The run starts it afresh once the tab
  // is on another job's application.
  const remembered = new Map<number, Remembered>();
  const listeners = new Set<() => void>();
  const show = (next: AgentShown) => {
    shown = next;
    for (const listener of listeners) listener();
  };
  const busy = () => shown.state.is === 'starting' || shown.state.is === 'working';
  const apply = (
    { tabId, title, site }: { tabId: number; title: string; site?: SiteName | undefined },
    approved?: Action,
  ) => {
    if (busy()) return;
    last = { tabId, title, site };
    const memory = remembered.get(tabId) ?? { newWords: false };
    remembered.set(tabId, memory);
    run = agentRun(
      servicesFor(tabId, title),
      goalFor(title),
      (state) => {
        show({ state, title, ...(site === undefined ? {} : { site }) });
      },
      memory,
    );
    void run.start(approved);
  };
  return {
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    apply: (tabId, title, site) => {
      apply({ tabId, title, site });
    },
    again: () => {
      if (last !== undefined) apply(last);
    },
    carryOn: () => {
      if (last === undefined) return;
      const { state } = shown;
      const review =
        state.is === 'ended' && state.ending.why === 'paused' && state.ending.pause.why === 'review'
          ? state.ending.pause.action
          : undefined;
      apply(last, review);
    },
    stop: () => {
      run?.stop();
    },
    back: () => {
      if (busy()) return;
      run = undefined;
      show(READY);
    },
  };
}
