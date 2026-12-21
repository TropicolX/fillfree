import type { Seen } from './seen';

/*
 * The fields ringed on the page beside the panel (SPEC 4.7: "Fields it can't fill confidently
 * are highlighted for the user"), kept in step with what the panel shows, over the line it holds
 * to that tab.
 */

/** What's ringed on a page: in which tab and frame, which fields. */
export interface Rings {
  tabId: number;
  frame: string;
  ids: readonly string[];
}

/** The run's states once it has had its go, or there was nothing for it to fill. */
const AFTER = new Set(['filled', 'stopped', 'nothing']);

/**
 * The fields to ring on the page the panel is beside: once a run has had its go on this visit,
 * or there's nothing fillfree can fill, each field still the person's (a card's question, a file
 * to attach, an open question), each a run filled without being sure of, and, once a run has
 * finished, each it tried that didn't take (seen live on Greenhouse). Nothing before
 * "Fill it", while a run is on, or on any other page; and not what a stopped run can still fill,
 * which is "Fill the rest"'s. After an undo, each field it couldn't take out, as its card points
 * at them (DESIGN 7, "An undo that left fields in").
 */
export function ringsOf(seen: Seen): Rings | undefined {
  if (seen.is !== 'application') return undefined;
  const stillIn = (seen.undone ?? []).map(({ id }) => id);
  if (!AFTER.has(seen.run.state)) {
    return stillIn.length === 0
      ? undefined
      : { tabId: seen.tabId, frame: seen.frame, ids: stillIn };
  }
  const finished = seen.run.state === 'filled';
  const left = seen.steps
    .filter(
      ({ by }) =>
        by === 'person' || by === 'model' || by === 'upload' || (by === 'code' && finished),
    )
    .map(({ field }) => field.id);
  const ids = [...new Set([...left, ...seen.unsure, ...stillIn])];
  return { tabId: seen.tabId, frame: seen.frame, ids };
}

/** What the auto-apply agent is acting on, to ring on the page: in which tab and frame, and how. */
export interface AgentRing {
  tabId: number;
  frame: string;
  id: string;
  doing: 'filling' | 'pressing';
}

/** A line held to a tab while its fields are ringed. */
export interface RingLine {
  /**
   * Rings these fields in that frame, and what the agent is acting on there, in place of any
   * rung before.
   */
  ask: (frame: string, ids: readonly string[], acting?: Pick<AgentRing, 'id' | 'doing'>) => void;
  /** Lets the line go, and the page takes its rings off. */
  letGo: () => void;
  /** Whether the page's end has gone: the tab loaded again or moved on to another page. */
  gone: () => boolean;
}

/** The panel as the rings follow it. */
interface Followed {
  seen: () => Seen;
  subscribe: (listener: () => void) => () => void;
}

/**
 * The agent's run as the rings follow it: what it's acting on now, if anything, and the fields
 * it stopped for the person on, while its card shows.
 */
interface Acting {
  acting: () => AgentRing | undefined;
  asked?: () => Rings | undefined;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Keeps the page's rings in step with the panel: rings what `ringsOf` says over a line held to
 * that tab, with what the agent is acting on where it's at work, or the fields it stopped for
 * where it stopped for the person; asks again only when that changes, and lets the line go when
 * there's nothing to ring or the panel is beside another tab. All go over the one line, in one
 * ask, as the page draws only the latest ask: two would take each other's rings off. When the
 * panel shuts, the line goes with it. Says how to stop following.
 */
export function holdRings(
  panel: Followed,
  lineTo: (tabId: number) => RingLine,
  agent?: Acting,
): () => void {
  // A line is held for a tab and the frame whose fields it rings. A page loaded again starts a
  // script of its own, under a new name, and the old line's end is gone with the old page; it's
  // let go and a new one held, never asked over.
  let held: { tabId: number; frame: string; line: RingLine; asked: string } | undefined;
  const letGo = () => {
    held?.line.letGo();
    held = undefined;
  };
  const follow = () => {
    const rings = ringsOf(panel.seen());
    const acting = agent?.acting();
    const stopped = acting === undefined ? agent?.asked?.() : undefined;
    // Where the agent is at work, or stopped for the person, the rings are its frame's: the
    // person's there, and its own.
    const its = acting ?? stopped;
    const ids =
      its === undefined || (rings?.tabId === its.tabId && rings.frame === its.frame)
        ? (rings?.ids ?? [])
        : [];
    const wanted =
      its !== undefined
        ? {
            tabId: its.tabId,
            frame: its.frame,
            ids: [...new Set([...ids, ...(stopped?.ids ?? [])])],
          }
        : rings !== undefined && rings.ids.length > 0
          ? rings
          : undefined;
    const same = held?.tabId === wanted?.tabId && held?.frame === wanted?.frame;
    if (held !== undefined && (!same || held.line.gone())) letGo();
    if (wanted === undefined) return;
    held ??= { tabId: wanted.tabId, frame: wanted.frame, line: lineTo(wanted.tabId), asked: '' };
    const doing = acting === undefined ? undefined : { id: acting.id, doing: acting.doing };
    const asked = `${wanted.frame} ${wanted.ids.join(' ')} ${doing === undefined ? '' : `${doing.doing} ${doing.id}`}`;
    if (asked === held.asked) return;
    held.asked = asked;
    held.line.ask(wanted.frame, wanted.ids, doing);
  };
  const stop = panel.subscribe(follow);
  const stopActing = agent?.subscribe(follow);
  follow();
  return () => {
    stop();
    stopActing?.();
    letGo();
  };
}
