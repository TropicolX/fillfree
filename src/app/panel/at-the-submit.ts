import type { LeftEmpty } from '../../agent/action';
import type { Step } from '../../engine/plan';
import { stepsLeft } from '../../engine/run';
import type { AgentHeld } from './agent-panel';
import type { AgentState } from './agent-run';
import type { Seen } from './seen';

/*
 * The agent's stop for the person's answers, over once they've dealt with the last of them: at the
 * form's submit, with nothing more the run could do, the application is ready for them to submit,
 * and nothing asks whether to go on (DESIGN 6, "The end, read from the form").
 */

/**
 * What they left empty of all they were asked, on the steps before and then here, where the
 * application is ready for them to submit: every question the run stopped on is answered, or
 * skipped on its card, the form needs nothing else, and the run had come to its end or left
 * nothing it could still fill. Nothing where it isn't: a card still asks, an answer the page
 * wouldn't take is theirs to put right there, or the run would send it itself, at "Carry on".
 */
export function leftAtSubmit(state: AgentState, seen: Seen): readonly LeftEmpty[] | undefined {
  if (state.is !== 'ended' || state.ending.why !== 'asked') return undefined;
  const { ask, atSubmit } = state.ending;
  if (atSubmit === undefined || !('fields' in ask)) return undefined;
  // Once the panel holds the form for the stop and has read it since.
  if (seen.is !== 'application' || seen.held === undefined) return undefined;
  const { steps, skipped } = seen;
  const open = stepsLeft(steps).map(({ field }) => field);
  const wanted = new Set(ask.fields.map(({ id }) => id));
  if (open.some(({ id }) => wanted.has(id) && !skipped.includes(id))) return undefined;
  const words = new Map<string, string>();
  for (const { id, words: said } of [...atSubmit.left, ...ask.fields]) {
    if (id !== undefined) words.set(id, said);
  }
  const others = open.filter(({ id }) => !words.has(id));
  if (others.some(({ required }) => required)) return undefined;
  if (!atSubmit.reached && others.length > 0) return undefined;
  const left: readonly LeftEmpty[] = [
    ...atSubmit.left.filter(({ id }) => id === undefined),
    ...open.flatMap(({ id }) => {
      const said = words.get(id);
      return said === undefined ? [] : [{ id, words: said }];
    }),
  ];
  return atSubmit.pause === undefined && left.length === 0 ? undefined : left;
}

/**
 * Whether the finish offers to keep filling: the application still has fields the run left empty
 * as it can do without them, and never asked the person about. Not once a run has gone through
 * those too (`every`): what's empty then, they left so.
 */
export function canKeepFilling(
  { state, every }: { state: AgentState; every?: true | undefined },
  steps: readonly Step[],
): boolean {
  if (every === true || state.is !== 'ended' || state.ending.why !== 'paused') return false;
  const { pause } = state.ending;
  if (pause.why !== 'ready-to-submit' && pause.why !== 'daily-cap') return false;
  const left = pause.why === 'ready-to-submit' ? (pause.left ?? []) : [];
  const asked = new Set(left.map(({ id }) => id));
  return stepsLeft(steps).some(({ field }) => field.apart !== true && !asked.has(field.id));
}

/** The form beside the panel, as this follows it. */
interface Followed {
  seen: () => Seen;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Ends the agent's run at the submit each time they've dealt with the last question it stopped on
 * (`leftAtSubmit`). Says how to stop following.
 */
export function endAtSubmit(
  agent: Pick<AgentHeld, 'shown' | 'dealtWith'>,
  application: Followed,
): () => void {
  return application.subscribe(() => {
    const left = leftAtSubmit(agent.shown().state, application.seen());
    if (left !== undefined) void agent.dealtWith(left);
  });
}
