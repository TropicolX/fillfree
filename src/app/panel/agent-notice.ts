import { oneLine } from '../../agent/view';
import type { AgentPanel, AgentShown } from './agent-panel';
import { agentStatus } from './agent-words';

/*
 * The auto-apply agent's run, told when it needs the person or ends, so they needn't watch it
 * (SPEC 4.9): one browser notification in the run's own words, and the toolbar icon
 * marked until they start again or go back to the form.
 */

/** A notification: the application it's about, and what happened there. */
export interface Notice {
  title: string;
  message: string;
}

/** The longest an application's name is in a notification's title, in characters. */
const LONGEST = 60;

/**
 * What the person is told as a run stops by itself: handed over, stopped, stuck, out of time,
 * sent, or the AI failed. Nothing for a run they stopped themselves, as they're there, or one
 * that never started for want of an AI, which the panel says as they press.
 */
export function noticeOf({ state, title }: AgentShown): Notice | undefined {
  if (state.is !== 'ended' && state.is !== 'failed') return undefined;
  if (state.is === 'ended' && state.ending.why === 'cancelled') return undefined;
  const name = oneLine(title);
  const cut = name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name;
  return { title: cut === '' ? 'Your application' : cut, message: agentStatus(state) };
}

/** What a run's end does outside the panel: a notification, and the toolbar icon's mark. */
export interface Telling {
  notify: (notice: Notice) => void;
  /** Marks the toolbar icon, or takes the mark off. */
  mark: (on: boolean) => void;
}

/**
 * Follows the agent's run: as it stops by itself, tells the person once and marks the icon; as
 * they start again or go back to the form, takes the mark off. The mark is the whole browser's
 * and outlives a panel, so a panel opening takes it off too: the person is looking now.
 * Says how to stop following.
 */
export function followAgent(agent: AgentPanel, { notify, mark }: Telling): () => void {
  mark(false);
  let was = agent.shown().state.is;
  return agent.subscribe(() => {
    const shown = agent.shown();
    const now = shown.state.is;
    if (now === was) return;
    was = now;
    if (now === 'starting' || now === 'ready') {
      mark(false);
      return;
    }
    const notice = noticeOf(shown);
    if (notice === undefined) return;
    notify(notice);
    mark(true);
  });
}
