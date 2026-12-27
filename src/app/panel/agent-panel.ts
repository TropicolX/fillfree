import type { Action, LeftEmpty } from '../../agent/action';
import type { Puts } from '../../agent/driver';
import type { Remembered } from '../../agent/loop';
import { askAfresh } from '../../agent/their-part';
import type { AddedEntry } from '../../engine/in-turn';
import type { SiteName } from '../../report/report';
import { agentRun, goalFor, type AgentServices, type AgentState } from './agent-run';
import type { Rings } from './rings';

/*
 * The auto-apply agent's run as the side panel holds it: one at a time, for the
 * application beside the panel, from the person's press to their way back to the form.
 */

/** A run's services as the panel holds them, with where on the tab its form was last found. */
export interface PanelServices extends AgentServices {
  /** The frame of the tab the form was last found in, where one was. */
  frame?: () => string | undefined;
  /**
   * Brings the tab forward and one field on it, by the ID the run read it under, into view, its
   * ring flashing (DESIGN 6, "Show me"): whether it's still on the page.
   */
  show?: (id: string) => Promise<boolean>;
}

/** What the panel shows of the agent: where its run is, and the application it's for. */
export interface AgentShown {
  state: AgentState;
  /** The application's title, as its page has it. */
  title: string;
  /** The job by name, as the panel's heading has it (`jobNamed`), where the run was given it. */
  job?: string;
  /** The site it's on, as a report names it, where the page's address was known. */
  site?: SiteName;
  /** The company the application is for, as the panel names it, where it's known. */
  company?: string;
  /** The tab the application is in, once a run has been started there. */
  tabId?: number;
  /** They asked the run to keep filling (`carryOn`), so it goes through every field. */
  every?: true;
  /**
   * The fields the runs there have filled so far, by their IDs, and the frame their form is in,
   * once it's found: the form's rows count each as it goes in (DESIGN 7, "The run shows the form's
   * rows from the press").
   */
  filled?: { frame: string; ids: readonly string[] };
}

/** What the runs in a tab put into its page (`Puts`), and the frame its form was last found in. */
export interface PutIn {
  tabId: number;
  frame: string;
  address: string;
  put: readonly (readonly [id: string, was: string])[];
  /** The jobs and schools put in whole, where there are any. */
  added?: readonly AddedEntry[];
}

/** The agent's run, as the side panel holds it. */
export interface AgentPanel {
  shown: () => AgentShown;
  subscribe: (listener: () => void) => () => void;
  /**
   * Starts a run on the application in that tab, on that site, for that company and job, unless
   * one is under way already.
   */
  apply: (tabId: number, title: string, site?: SiteName, company?: string, job?: string) => void;
  /** Starts the last run's application again. */
  again: () => void;
  /**
   * Goes on where the run stopped for the person: once they've done what only they can (a
   * check, an account, an email, a question), or, where it stopped for review, with their OK
   * on the step it stopped before. With `every`, where it was ready for them to submit: with the
   * fields it left empty as the form can do without them, asking them what its AI can't answer
   * (DESIGN 6, "The end, read from the form").
   */
  carryOn: (every?: true) => void;
  /** Stops the run at once. */
  stop: () => void;
  /**
   * Ends the run where it stopped at a site fillfree may not use yet, as the person said no to it
   * (SPEC 2.7), saying so; nothing where it didn't stop there.
   */
  notAllowed: () => void;
  /** Back to the form, once the run is over. */
  back: () => void;
  /**
   * The fields on the page the run stopped for the person on, to ring while its card shows
   * (DESIGN 6): none where its AI named none, or once the card goes.
   */
  asked: () => Rings | undefined;
  /** Shows the person one of those fields on the page: whether it's still there. */
  show: (id: string) => Promise<boolean>;
  /**
   * What the runs in the last run's tab put into its page, for "Undo the fill" once a run is
   * over: nothing while one is on, before one, or where nothing went in.
   */
  put: () => PutIn | undefined;
  /** What the runs in the last run's tab put into its page is out again: it's kept no more. */
  tookOut: () => void;
}

/** The run as the panel's own page holds it: with its end at the submit, which no view asks for. */
export interface AgentHeld extends AgentPanel {
  /**
   * Ends the run at the form's submit, ready for them, where they've dealt with every question it
   * stopped on, with those they left empty; nothing where it didn't stop so (`leftAtSubmit`).
   */
  dealtWith: (left: readonly LeftEmpty[]) => Promise<void>;
  /**
   * The form's submit, theirs to press once the run is over there, to mark on the page with "Your
   * turn", and what they left empty, to ring (DESIGN 6, "The end, read from the form").
   */
  ready: () => Rings | undefined;
}

const READY: AgentShown = { state: { is: 'ready' }, title: '' };

/** The application a run was started on, to start again. */
interface Applied {
  tabId: number;
  title: string;
  site?: SiteName | undefined;
  company?: string | undefined;
  job?: string | undefined;
  every?: true;
}

/** The agent's run for the side panel, with the services for a run in a tab. */
export function agentPanel(
  servicesFor: (
    tabId: number,
    title: string,
    site: SiteName | undefined,
    puts: Puts,
  ) => PanelServices,
): AgentHeld {
  let shown = READY;
  let run: ReturnType<typeof agentRun> | undefined;
  // The last run's services: where its form was found, once it's over.
  let services: PanelServices | undefined;
  let last: Applied | undefined;
  // What the runs in each tab remember, for the next run there, however the page is titled now
  // and wherever the person went between. The run starts it afresh once the tab
  // is on another job's application.
  const remembered = new Map<number, Remembered>();
  // What the runs in each tab put into its page, so a run carried on there adds to what the one
  // before put in, and one "Undo the fill" takes out both. On another page it starts afresh.
  const puts = new Map<number, Puts>();
  const listeners = new Set<() => void>();
  const show = (next: AgentShown) => {
    shown = next;
    for (const listener of listeners) listener();
  };
  const busy = () => shown.state.is === 'starting' || shown.state.is === 'working';
  const apply = (applied: Applied, approved?: Action) => {
    if (busy()) return;
    const { tabId, title, site, company, job, every } = applied;
    last = applied;
    const memory = remembered.get(tabId) ?? { newWords: false };
    remembered.set(tabId, memory);
    const put = puts.get(tabId) ?? { address: '', put: [], added: [] };
    puts.set(tabId, put);
    const mine = servicesFor(tabId, title, site, put);
    services = mine;
    const filled = (): Pick<AgentShown, 'filled'> => {
      const frame = mine.frame?.();
      return frame === undefined ? {} : { filled: { frame, ids: put.put.map(([id]) => id) } };
    };
    put.changed = () => {
      if (busy() && services === mine) show({ ...shown, ...filled() });
    };
    const its = agentRun(
      mine,
      goalFor(title, every),
      (state) => {
        // One gone back from, or carried on from, may still be reading its page (`dealtWith`).
        if (run !== its) return;
        show({
          state,
          title,
          ...(site === undefined ? {} : { site }),
          ...(company === undefined ? {} : { company }),
          ...(job === undefined ? {} : { job }),
          tabId,
          ...(every === undefined ? {} : { every }),
          ...filled(),
        });
      },
      memory,
      every,
    );
    run = its;
    void its.start(approved);
  };
  return {
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    apply: (tabId, title, site, company, job) => {
      // Started afresh from the form, it may ask what they skipped before: "Carry on" never does.
      const before = busy() ? undefined : remembered.get(tabId);
      if (before !== undefined) askAfresh(before);
      apply({ tabId, title, site, company, job });
    },
    again: () => {
      if (last !== undefined) apply(last);
    },
    carryOn: (every) => {
      if (last === undefined) return;
      const { state } = shown;
      const review =
        state.is === 'ended' && state.ending.why === 'paused' && state.ending.pause.why === 'review'
          ? state.ending.pause.action
          : undefined;
      apply(every === undefined ? last : { ...last, every }, review);
    },
    stop: () => {
      run?.stop();
    },
    notAllowed: () => {
      run?.notAllowed();
    },
    dealtWith: async (left) => {
      await run?.dealtWith(left);
    },
    back: () => {
      if (busy()) return;
      run = undefined;
      show(READY);
    },
    asked: () => {
      const { state } = shown;
      if (state.is !== 'ended' || state.ending.why !== 'asked' || last === undefined) {
        return undefined;
      }
      const { ask } = state.ending;
      const frame = services?.frame?.();
      if (!('fields' in ask) || frame === undefined) return undefined;
      return { tabId: last.tabId, frame, ids: ask.fields.map(({ id }) => id) };
    },
    ready: () => {
      const { state } = shown;
      const frame = services?.frame?.();
      if (state.is !== 'ended' || state.ending.why !== 'paused') return undefined;
      const { pause } = state.ending;
      if (last === undefined || frame === undefined) return undefined;
      if (pause.why !== 'ready-to-submit' && pause.why !== 'daily-cap') return undefined;
      const left = pause.why === 'ready-to-submit' ? (pause.left ?? []) : [];
      return { tabId: last.tabId, frame, ids: left.flatMap(({ id }) => id ?? []), onward: true };
    },
    show: (id) => services?.show?.(id) ?? Promise.resolve(false),
    put: () => {
      const frame = services?.frame?.();
      if (busy() || last === undefined || frame === undefined) return undefined;
      const kept = puts.get(last.tabId);
      if (kept === undefined || kept.put.length + kept.added.length === 0) return undefined;
      const { address, put, added } = kept;
      const whole = added.length === 0 ? {} : { added: [...added] };
      return { tabId: last.tabId, frame, address, put: [...put], ...whole };
    },
    tookOut: () => {
      const kept = last === undefined ? undefined : puts.get(last.tabId);
      if (kept !== undefined) Object.assign(kept, { put: [], added: [] });
    },
  };
}

/**
 * Asks `look` each time a run is over, however it ended, so the panel looks at the page as the
 * run left it: its form's sections and what's left on it, under the run's line (DESIGN 7, "The
 * agent's run has a fill's ways back").
 */
export function lookWhenOver(agent: AgentPanel, look: () => void): () => void {
  let busy = false;
  return agent.subscribe(() => {
    const { is } = agent.shown().state;
    const now = is === 'starting' || is === 'working';
    if (busy && !now) look();
    busy = now;
  });
}

/**
 * Says what the runs put into a page each time that changes, so the panel counts it as filled
 * where it looks at that form (DESIGN 7, "The agent's run has a fill's ways back"): none while a
 * run is on.
 */
export function countWhenPut(
  agent: AgentPanel,
  ranHere: (put: PutIn | undefined) => void,
): () => void {
  ranHere(agent.put());
  return agent.subscribe(() => {
    ranHere(agent.put());
  });
}

/**
 * Holds the form where a run stopped for the person's answers, each time that changes, so the
 * panel asks them there on its own cards (DESIGN 6, "The agent's stop for the person's answers"),
 * and lets it go once the stop is over, however it ends.
 */
export function holdWhenAsked(
  agent: AgentPanel,
  hold: (at: Rings | undefined) => void,
): () => void {
  hold(agent.asked());
  return agent.subscribe(() => {
    hold(agent.asked());
  });
}
