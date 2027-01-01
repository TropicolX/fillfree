import { describe, expect, it } from 'vitest';
import type { Step } from '../../engine/plan';
import { field } from './application-world';
import { holdRings, ringsOf, type AgentRing, type RingLine, type Rings } from './rings';
import type { RunState } from './run-words';
import type { Seen } from './seen';

/* The fields ringed on the page beside the panel, as the panel's state says, on a made-up form. */

const NAME: Step = { field: field('e1', 'Name'), topic: 'full-name', by: 'nobody', why: 'filled' };
const WHY: Step = { field: field('e2', 'Why us?'), topic: 'question', by: 'model' };
const SPONSOR: Step = {
  field: field('e3', 'Will you need sponsorship?'),
  topic: 'visa-sponsorship',
  by: 'person',
  why: 'never-guessed',
};
const LETTER: Step = { field: field('e4', 'Cover letter'), topic: 'cover-letter', by: 'upload' };
const EMAIL: Step = {
  field: field('e5', 'Email'),
  topic: 'email',
  by: 'code',
  from: 'profile',
  fit: { kind: 'text', text: 'linnea.h@example.com', sure: true },
};

/** The panel beside an application, in a run's state, with its steps as they stand. */
const beside = (
  run: RunState,
  steps: Step[],
  unsure: string[] = [],
  tabId = 7,
  frame = 'top',
): Seen => ({
  is: 'application',
  tabId,
  frame,
  title: 'Harbour Pilot',
  job: 'Harbour Pilot',
  steps,
  proposed: [],
  run,
  filled: [],
  unsure,
  aside: [],
  skipped: [],
  said: null,
  opening: null,
  typed: [],
  found: null,
  resumeKept: false,
  kept: [],
  leftover: null,
  undoable: false,
  undone: null,
  canTone: false,
  noAi: null,
  told: null,
  agentMode: 'review-before-submit',
  filledBefore: false,
  changeable: false,
  changing: null,
  story: null,
  tap: null,
  tellable: {},
  ownTaps: {},
  resumable: [],
  oneTaps: [],
  matching: [],
  refusedEarly: false,
  storyOffer: null,
  drafts: [],
});

const FILLED: RunState = { state: 'filled', filled: 2, total: 5, yours: 3 };

describe('what’s ringed on the page', () => {
  it('after a run, each field still the person’s and each one filled unsure, once each', () => {
    const seen = beside(FILLED, [NAME, WHY, SPONSOR, LETTER], ['e1', 'e3']);

    expect(ringsOf(seen)).toEqual({ tabId: 7, frame: 'top', ids: ['e2', 'e3', 'e4', 'e1'] });
  });

  it('after a finished run, a fill it tried that didn’t take', () => {
    // The email stayed code's: the page didn't take it.
    expect(ringsOf(beside(FILLED, [NAME, EMAIL, SPONSOR]))?.ids).toEqual(['e5', 'e3']);
  });

  it('nothing before "Fill it", or while a run is on, and not what a run can still fill', () => {
    expect(
      ringsOf(beside({ state: 'ready', fillable: 1, total: 3 }, [EMAIL, SPONSOR])),
    ).toBeUndefined();
    expect(ringsOf(beside({ state: 'filling' }, [EMAIL, SPONSOR]))).toBeUndefined();
    // Stopped, what code can still fill is "Fill the rest"'s, not the person's.
    const stopped = beside({ state: 'stopped', filled: 1, total: 3 }, [EMAIL, SPONSOR]);
    expect(ringsOf(stopped)?.ids).toEqual(['e3']);
    expect(ringsOf({ is: 'elsewhere' })).toBeUndefined();
  });

  it('after an undo, each field it couldn’t take out, as its card points at them', () => {
    const ready = beside({ state: 'ready', fillable: 1, total: 3 }, [NAME, WHY, SPONSOR]);
    if (ready.is !== 'application') throw new Error('Not beside an application');
    const undone = [
      { id: 'e1', asked: 'Name' },
      { id: 'e5', asked: 'Email' },
    ];
    expect(ringsOf({ ...ready, undone })).toEqual({ tabId: 7, frame: 'top', ids: ['e1', 'e5'] });
    // Filled again: the person's, and the undo's, once each.
    expect(ringsOf({ ...ready, undone, run: FILLED })?.ids).toEqual(['e2', 'e3', 'e1', 'e5']);
  });

  it('every field the person has, where there’s nothing fillfree can fill', () => {
    expect(ringsOf(beside({ state: 'nothing', yours: 2 }, [WHY, SPONSOR]))?.ids).toEqual([
      'e2',
      'e3',
    ]);
  });
});

describe('ringing the way on once every card is done (DESIGN 7)', () => {
  it('rings it once the run has had its go and no card is left, answered or skipped', () => {
    expect(ringsOf(beside(FILLED, [NAME, EMAIL]))?.onward).toBe(true);
    // A card skipped is set aside: its field stays ringed, and the way on is next.
    const skipped = { ...beside(FILLED, [NAME, SPONSOR]), aside: ['e3'] };
    expect(ringsOf(skipped)).toEqual({ tabId: 7, frame: 'top', ids: ['e3'], onward: true });
    // Nothing fillfree could fill, every card answered.
    expect(ringsOf(beside({ state: 'nothing', yours: 1 }, [NAME]))?.onward).toBe(true);
  });

  it('rings it not while a card asks, an answer is gone back to, or the run stopped or is on', () => {
    expect(ringsOf(beside(FILLED, [NAME, SPONSOR]))?.onward).toBeUndefined();
    const changing = { ...beside(FILLED, [NAME]), changing: { step: NAME, answer: 'Linnea' } };
    expect(ringsOf(changing as Seen)?.onward).toBeUndefined();
    expect(
      ringsOf(beside({ state: 'stopped', filled: 1, total: 2 }, [NAME]))?.onward,
    ).toBeUndefined();
    expect(ringsOf(beside({ state: 'filling' }, [NAME]))).toBeUndefined();
  });
});

describe('keeping the rings in step with the panel', () => {
  /** A panel whose state the test sets, and a line that writes down what it's asked. */
  function world(first: Seen) {
    let seen = first;
    const listeners = new Set<() => void>();
    const said: string[] = [];
    const panel = {
      seen: () => seen,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    // The page's end of the line, which the test can take away as a load does.
    const ends: { gone: boolean }[] = [];
    const lineTo = (tabId: number): RingLine => {
      said.push(`open ${String(tabId)}`);
      const end = { gone: false };
      ends.push(end);
      return {
        ask: (frame, ids, acting, onward) =>
          said.push(
            `ask ${frame} ${ids.join(',')}${acting === undefined ? '' : ` ${acting.doing} ${acting.id}`}${onward === true ? ' onward' : ''}`,
          ),
        letGo: () => said.push(`let go ${String(tabId)}`),
        gone: () => end.gone,
      };
    };
    const becomes = (next: Seen) => {
      seen = next;
      for (const listener of listeners) listener();
    };
    return { panel, lineTo, said, becomes, ends };
  }

  it('holds a line while there’s something to ring, asks again only when it changes, and lets go', () => {
    const { panel, lineTo, said, becomes } = world(beside(FILLED, [WHY, SPONSOR]));

    const stop = holdRings(panel, lineTo);
    becomes(beside(FILLED, [WHY, SPONSOR]));
    // The person answered one on its card.
    becomes(beside(FILLED, [WHY, { ...SPONSOR, by: 'nobody', why: 'filled' }]));
    // And the other: with no card left, the way on is theirs, on the same line.
    becomes(beside(FILLED, [{ ...WHY, by: 'nobody', why: 'filled' }]));
    becomes(beside(FILLED, [SPONSOR]));
    becomes(beside({ state: 'ready', fillable: 1, total: 2 }, [SPONSOR]));
    stop();

    expect(said).toEqual([
      'open 7',
      'ask top e2,e3',
      'ask top e2',
      'ask top  onward',
      'ask top e3',
      'let go 7',
    ]);
  });

  it('lets go of one tab’s line for another’s, and holds none beside anything else', () => {
    const { panel, lineTo, said, becomes } = world(beside(FILLED, [SPONSOR]));

    holdRings(panel, lineTo);
    becomes(beside(FILLED, [WHY], [], 9));
    becomes({ is: 'elsewhere' });

    expect(said).toEqual(['open 7', 'ask top e3', 'let go 7', 'open 9', 'ask top e2', 'let go 9']);
  });

  it('holds a new line for a page loaded again, never asking over the old one', () => {
    const { panel, lineTo, said, becomes, ends } = world(
      beside({ state: 'nothing', yours: 1 }, [SPONSOR]),
    );

    holdRings(panel, lineTo);
    // The page loads again: its script starts under a new name, and the old line's end is gone.
    const [first] = ends;
    if (first !== undefined) first.gone = true;
    becomes(beside({ state: 'nothing', yours: 1 }, [SPONSOR], [], 7, 'after-load'));

    expect(said).toEqual(['open 7', 'ask top e3', 'let go 7', 'open 7', 'ask after-load e3']);
  });

  it('holds a new line in place of one whose end went, though the fields are the same', () => {
    const { panel, lineTo, said, becomes, ends } = world(beside(FILLED, [SPONSOR]));

    holdRings(panel, lineTo);
    const [first] = ends;
    if (first !== undefined) first.gone = true;
    becomes(beside(FILLED, [SPONSOR]));

    expect(said).toEqual(['open 7', 'ask top e3', 'let go 7', 'open 7', 'ask top e3']);
  });

  it('rings what the agent is acting on over the same line, beside the person’s on its frame, in one ask', () => {
    const READY: RunState = { state: 'ready', fillable: 1, total: 5 };
    const { panel, lineTo, said, becomes } = world(beside(READY, [WHY, SPONSOR]));
    let acting: AgentRing | undefined;
    const listeners = new Set<() => void>();
    const agent = {
      acting: () => acting,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const acts = (next: AgentRing | undefined) => {
      acting = next;
      for (const listener of listeners) listener();
    };

    const stop = holdRings(panel, lineTo, agent);
    acts({ tabId: 7, frame: 'top', id: 'e5', doing: 'filling' });
    acts(undefined);
    // A run that has had its go rings the person's fields, and the agent's beside them.
    becomes(beside(FILLED, [WHY, SPONSOR]));
    acts({ tabId: 7, frame: 'top', id: 'e9', doing: 'pressing' });
    // The agent at work in another frame rings only there.
    acts({ tabId: 7, frame: 'board', id: 'e2', doing: 'filling' });
    acts(undefined);
    stop();

    expect(said).toEqual([
      'open 7',
      'ask top  filling e5',
      'let go 7',
      'open 7',
      'ask top e2,e3',
      'ask top e2,e3 pressing e9',
      'let go 7',
      'open 7',
      'ask board  filling e2',
      'let go 7',
      'open 7',
      'ask top e2,e3',
      'let go 7',
    ]);
    expect(listeners.size).toBe(0);
  });

  it('rings the fields the agent stopped for the person on while its card shows, with the person’s on its frame (DESIGN 6)', () => {
    const { panel, lineTo, said, becomes } = world(beside(FILLED, [WHY, SPONSOR]));
    let acting: AgentRing | undefined;
    let asked: Rings | undefined;
    const listeners = new Set<() => void>();
    const agent = {
      acting: () => acting,
      asked: () => asked,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const told = () => {
      for (const listener of listeners) listener();
    };

    const stop = holdRings(panel, lineTo, agent);
    acting = { tabId: 7, frame: 'top', id: 'e9', doing: 'pressing' };
    told();
    // It stops at the submit for two fields, one of them the person's already.
    acting = undefined;
    asked = { tabId: 7, frame: 'top', ids: ['e3', 'e8'] };
    told();
    // Its card goes: back to the form, or on again.
    asked = undefined;
    told();
    // In another frame, only its own are ringed.
    asked = { tabId: 7, frame: 'board', ids: ['e4'] };
    told();
    becomes(beside(FILLED, [], [], 9));
    stop();

    expect(said).toEqual([
      'open 7',
      'ask top e2,e3',
      'ask top e2,e3 pressing e9',
      'ask top e2,e3,e8',
      'ask top e2,e3',
      'let go 7',
      'open 7',
      'ask board e4',
      'let go 7',
    ]);
    expect(listeners.size).toBe(0);
  });

  it('marks the submit once the agent’s run is over there, with what they left empty ringed (DESIGN 6)', () => {
    // The panel's own run has filled nothing, so nothing of its is ringed.
    const { panel, lineTo, said } = world(beside({ state: 'ready', fillable: 1, total: 2 }, []));
    let asked: Rings | undefined = { tabId: 7, frame: 'top', ids: ['e3', 'e8'] };
    let ready: Rings | undefined;
    const listeners = new Set<() => void>();
    const agent = {
      acting: () => undefined,
      asked: () => asked,
      ready: () => ready,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const told = () => {
      for (const listener of listeners) listener();
    };

    const stop = holdRings(panel, lineTo, agent);
    asked = undefined;
    ready = { tabId: 7, frame: 'top', ids: ['e8'], onward: true };
    told();
    ready = undefined;
    told();
    stop();

    expect(said).toEqual(['open 7', 'ask top e3,e8', 'ask top e8 onward', 'let go 7']);
  });
});
