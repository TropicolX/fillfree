import { ProviderError, type ProviderErrorKind } from '../../ai/errors';
import type { Moved } from '../../ai/moving';
import type { PlantedInstruction } from '../../ai/planted-instructions';
import type { NoRoute, Route } from '../../ai/router';
import { isEmpty, type Action, type LeftEmpty } from '../../agent/action';
import {
  runAgent,
  untoldOn,
  type AgentPage,
  type Ending,
  type Remembered,
  type RunEvent,
} from '../../agent/loop';
import { DEFAULT_POLICY, type NoAiHold, type Pause, type Policy } from '../../agent/policy';
import { theirPart } from '../../agent/their-part';
import { plantedOnPage } from '../../agent/view';
import { actingOf, lineOf, type RunLine } from '../../agent/words';
import type { Answers } from '../../engine/plan';
import type { CodeFill } from '../../engine/run';
import type { LogEntry } from '../../ui/components/ActivityLog';
import type { ProviderRef } from '../../ai/providers';
import type { SiteName } from '../../report/report';
import type { Totals } from '../../totals/totals';
import { clockTime } from '../clock';
import { narrate, type Filled } from '../onboarding/narrate';
import { failedSaid, movedLine, type Said } from './agent-words';

/*
 * The auto-apply agent's run on the application beside the panel (SPEC 4.9): started
 * at the person's press, it drives the page with their AI, tells each thing it does as a line in
 * the activity log, rings what it's acting on, and stops the moment they say. The page itself is
 * the panel's to give (`drivenPage` on the tab); what's shown of all this is the panel's to draw.
 */

/** What the agent's run needs from the rest of fillfree, each a stand-in in tests. */
export interface AgentServices {
  /**
   * The person's AI for the agent: a strong model that answers in a fixed shape, or why none. It
   * moves to the next free one as one's allowance is used up, and tells `moved` (`movingOn`).
   */
  route: (moved?: Moved) => Promise<Route>;
  /** What the person has told fillfree: the profile and the saved answers. */
  answers: () => Promise<Answers>;
  /** The application's page, driven through fillfree's script on the tab. */
  page: (answers: Answers) => AgentPage;
  /** Whether fillfree may use a site yet (SPEC 2.7): asked before the agent goes to one. */
  mayUse: (address: string) => Promise<boolean>;
  /** How far the agent goes by itself; "review before submit" until settings say otherwise. */
  policy?: () => Promise<Policy>;
  /**
   * Told once a run that worked on the page is over, however it ended (nothing where the AI
   * failed): the tracker keeps its record. One that fails never changes how the run ended.
   */
  finished?: (ending: Ending | undefined) => Promise<unknown>;
  /** Hears that a page was read, once what the run remembers has what it shows (`runAgent`). */
  learned?: () => Promise<void>;
  /** What the agent is acting on now, to ring on the page, or nothing once it's done. */
  acting?: (acting: { id: string; doing: 'filling' | 'pressing' } | undefined) => void;
  /**
   * Where the employer asks for no AI and the person hasn't chosen to use theirs there, what it
   * said and its company, for the run to stop before its model is asked (SPEC 2.4; `runAgent`).
   */
  heldBy?: (address: string, said: string | undefined) => Promise<NoAiHold | undefined>;
  /**
   * The day's totals (SPEC 2.9), where each run that works on the page is counted as a fill on
   * `site`: started, the fields it filled, finished where it reached the submit, and the fields it
   * left for the person where it asks them. Left out, nothing is counted.
   */
  totals?: Pick<Totals, 'count'>;
  /** The site the application is on, as a report names it: another site where it isn't known. */
  site?: SiteName;
  /**
   * Says they've had fillfree fill a form, as a run that works on the page does
   * (`filledBefore`).
   */
  filled?: () => Promise<void>;
  now?: () => Date;
}

/**
 * How a run ended: as the loop ended it (`Ending`), or, where it stopped at a site fillfree may
 * not use yet, at the person's no to it there (SPEC 2.7: "If the user says no, fillfree skips that
 * job"), with the site's host.
 */
export type RunEnding = Ending | { why: 'not-allowed'; host: string };

/** Where the agent's run is, for the panel to show. */
export type AgentState =
  /** Not started: the person can start it. */
  | { is: 'ready' }
  /** Starting: finding the person's AI and the page. */
  | { is: 'starting' }
  /** No AI of theirs can drive a page, and why: none connected, or none strong enough. */
  | { is: 'no-ai'; why: NoRoute }
  /**
   * At work: what it has done, newest last, the one under way marked "Now", and the lines written
   * for an AI on the page it read last (`plantedOnPage`), as each state with a log has; none where
   * left out. `acting` is the field or button it's on, by its ID, while it is.
   */
  | {
      is: 'working';
      lines: readonly LogEntry[];
      planted?: readonly PlantedInstruction[];
      acting?: string;
    }
  /**
   * Over, and how: stopped, handed over, sent, or stuck (`RunEnding`), with what it did. `closing`
   * while the page is read after the last answer it stopped for, to say what's left of it.
   */
  | {
      is: 'ended';
      ending: RunEnding;
      closing?: true;
      lines: readonly LogEntry[];
      planted?: readonly PlantedInstruction[];
    }
  /**
   * Over because the AI failed, and how (a rate limit, a refused key), or something else did
   * (`unknown`), with what it says of it and what it did.
   */
  | {
      is: 'failed';
      kind: ProviderErrorKind | 'unknown';
      said: Said;
      lines: readonly LogEntry[];
      planted?: readonly PlantedInstruction[];
    };

/**
 * What the agent is asked to do on an application, by its title: fill it, or, where they asked it
 * to keep filling (`every`), what's still empty too. The title is page text, or a job board's: it
 * reaches the model inside the run's own marked block, never in fillfree's instructions.
 */
export const goalFor = (title: string, every = false) =>
  every
    ? `Fill whatever is still empty in the application titled "${title}", its optional fields too, up to its submit button, and stop there.`
    : `Fill the application titled "${title}" up to its submit button, and stop there.`;

/**
 * Whether a run got to the end of its form: sent, or stopped before the submit, for the person
 * to press it, at the day's limit, or after a press it can't tell went.
 */
export const reachedTheEnd = (ending: Ending): boolean =>
  ending.why === 'sent' ||
  (ending.why === 'paused' &&
    (ending.pause.why === 'ready-to-submit' ||
      ending.pause.why === 'daily-cap' ||
      ending.pause.why === 'submit-unclear'));

/** How much one application may take: turns of the model, and time. */
const BUDGET = { turns: 60, ms: 15 * 60_000 };

/** Whether two pages' lines written for an AI are the same lines, from the same page. */
const samePlanted = (one: readonly PlantedInstruction[], other: readonly PlantedInstruction[]) =>
  one.length === other.length &&
  one.every(({ source, sentence }, at) => {
    const was = other[at];
    return was?.source === source && was.sentence === sentence;
  });

/** The agent's run on one application, by its goal; `changed` hears every new state. */
export function agentRun(
  services: AgentServices,
  goal: string,
  changed: (state: AgentState) => void,
  /** What earlier runs on this application remembered (`Remembered`). */
  remembered: Remembered = { newWords: false },
  /** They asked it to keep filling, the fields the form can do without too. */
  every = false,
) {
  const now = services.now ?? (() => new Date());
  let lines: LogEntry[] = [];
  // What code is filling now, told as a fill's log tells it, in groups that grow as their next
  // field goes in (`narrate`), under the lines before it. Over once the run does something else.
  let codes: { id: string; over: readonly LogEntry[]; filled: Filled[] } | undefined;
  let planted: PlantedInstruction[] = [];
  let made = 0;
  let stopping: AbortController | undefined;
  /** Reads the page the run is on, or was on once it's over. */
  let readsPage: (() => ReturnType<AgentPage['read']>) | undefined;
  // The fields this run has filled, for the day's totals: code's, as it counts them, and its own
  // that took, each once however often it's filled again, by the page it's on and its ID there.
  let filled = 0;
  const filledHere = new Set<string>();
  let at = '';
  const tally = () => filled + filledHere.size;
  let state: AgentState = { is: 'ready' };
  const set = (next: AgentState) => {
    state = next;
    changed(state);
  };

  /** A line into the log, at `time`. */
  const add = (line: RunLine, time: string) => {
    made += 1;
    codes = undefined;
    lines = [...lines, { id: `line-${String(made)}`, ...line, time }];
  };

  /** What code filled, a field or a whole job, into the group of the log's lines it belongs to. */
  const filledByCode = (fill: CodeFill) => {
    if (codes === undefined) {
      made += 1;
      // A turn that ended in a wait leaves its "Now" line, as nothing was done: over as fields go in.
      lines = lines.filter(({ time }) => time !== 'Now');
      codes = { id: `line-${String(made)}`, over: lines, filled: [] };
    }
    const { id, over, filled: soFar } = codes;
    soFar.push({ ...fill, at: now() });
    lines = [
      ...over,
      ...narrate(soFar, clockTime).map((entry) => ({ ...entry, id: `${id}-${entry.id}` })),
    ];
  };

  /** A thing the run did, into the log and onto the page. */
  const heard = (event: RunEvent) => {
    if (event.is === 'code') {
      const { is: _, ...fill } = event;
      // One put in whole is no field of the form, as a fill's count has it.
      if (fill.from !== 'added') filled += 1;
      filledByCode(fill);
      set({ is: 'working', lines, planted });
      return;
    }
    if (event.is === 'drafted' || event.is === 'picked') {
      filled += event.filled;
    } else if (event.is === 'done' && event.action.action === 'fill' && event.outcome.done) {
      filledHere.add(`${at} ${event.action.id}`);
    }
    const acting = actingOf(event);
    if (event.is !== 'looking') services.acting?.(acting);
    const line = lineOf(event);
    // What was under way is done, or didn't take: its "Now" line goes either way.
    lines = lines.filter(({ time }) => time !== 'Now');
    const underWay = event.is === 'doing' || event.is === 'looking';
    if (line !== undefined) add(line, underWay ? 'Now' : clockTime(now()));
    set({
      is: 'working',
      lines,
      planted,
      ...(acting === undefined ? {} : { acting: acting.id }),
    });
  };

  /** The work moved to another AI as one's allowance was used up: the log says which, and why. */
  const moved: Moved = (to, from, until) => {
    // Over the line under way: the work goes on there.
    const underWay = lines.filter(({ time }) => time === 'Now');
    lines = lines.filter(({ time }) => time !== 'Now');
    add(movedLine(to, from, clockTime(until)), clockTime(now()));
    lines = [...lines, ...underWay];
    if (state.is === 'working') set({ is: 'working', lines, planted });
  };

  return {
    /** Where the run is now. */
    state: () => state,
    /**
     * Starts the run, unless one is under way already; resolves once it's over. `approved` is
     * the one action the person approved where the last run stopped for review.
     */
    start: async (approved?: Action) => {
      if (state.is === 'starting' || state.is === 'working') return;
      lines = [];
      codes = undefined;
      planted = [];
      filled = 0;
      filledHere.clear();
      const site = services.site ?? 'another site';
      // The stop is there from the first moment: a press while the run is still starting
      // starts nothing.
      const stop = new AbortController();
      stopping = stop;
      let worked = false;
      const stopped = () => {
        if (!stop.signal.aborted) return false;
        set({ is: 'ended', ending: { why: 'cancelled' }, lines, planted });
        return true;
      };
      set({ is: 'starting' });
      // The AI the run goes to, once it's known: its failures are said by its name.
      let provider: ProviderRef | undefined;
      // Whatever fails, starting included (storage, a tab gone), ends the run as failed, so a
      // press after it starts a new one.
      try {
        const route = await services.route(moved);
        if (stopped()) return;
        if (!route.ok) {
          set({ is: 'no-ai', why: route.reason });
          return;
        }
        provider = route.provider.ref;
        const answers = await services.answers();
        const policy = (await services.policy?.()) ?? DEFAULT_POLICY;
        if (stopped()) return;
        const driven = services.page(answers);
        readsPage = () => driven.read();
        // The page each read is of, as a page's IDs are its own: another page's "e2" is another field.
        const page: AgentPage = {
          ...driven,
          read: async () => {
            const read = await driven.read();
            at = read.address;
            // What's written for an AI on it, said over the log while the run is on it: told only
            // where it's changed, as each page is read again every turn.
            const found = plantedOnPage(read.address, read.elements);
            if (!samePlanted(found, planted)) {
              planted = found;
              if (state.is === 'working') set({ is: 'working', lines, planted });
            }
            return read;
          },
        };
        worked = true;
        // One that goes on from a step the person approved in review, or from the form's end to
        // keep filling, is the same fill, and its end was counted then.
        if (approved === undefined && !every) void services.totals?.count(`fills started: ${site}`);
        void services.filled?.().catch(() => undefined);
        set({ is: 'working', lines, planted });
        const { ending } = await runAgent({
          goal,
          page,
          model: route.provider,
          budget: BUDGET,
          policy,
          mayUse: services.mayUse,
          signal: stop.signal,
          onEvent: heard,
          remembered,
          ...(services.learned === undefined ? {} : { learned: services.learned }),
          every,
          ...(approved === undefined ? {} : { approved }),
          ...(services.heldBy === undefined ? {} : { heldBy: services.heldBy }),
        });
        lines = lines.filter(({ time }) => time !== 'Now');
        void services.totals?.count(`fields filled: ${site}`, tally());
        if (reachedTheEnd(ending) && !every) void services.totals?.count(`fills finished: ${site}`);
        if (ending.why === 'asked' && 'fields' in ending.ask) {
          void services.totals?.count(`fields left: ${site}`, ending.ask.fields.length);
        }
        set({ is: 'ended', ending, lines, planted });
        await services.finished?.(ending).catch(() => undefined);
      } catch (error) {
        lines = lines.filter(({ time }) => time !== 'Now');
        // What a run that worked on the page filled before the AI failed is counted.
        if (worked) void services.totals?.count(`fields filled: ${site}`, tally());
        set({
          is: 'failed',
          kind: error instanceof ProviderError ? error.kind : 'unknown',
          said: failedSaid(error, provider),
          lines,
          planted,
        });
        // A run that worked on the page before the AI failed still leaves its record.
        if (worked) await services.finished?.(undefined).catch(() => undefined);
      } finally {
        services.acting?.(undefined);
        if (stopping === stop) stopping = undefined;
      }
    },
    /** Stops the run at once: nothing more is done, and what's under way is the last. */
    stop: () => {
      stopping?.abort();
    },
    /**
     * The person has dealt with every question the run stopped on, at the form's submit: the run is
     * over there, ready for them to submit, with what they left empty (`leftAtSubmit`). The page
     * is read once more for that, as one skipped on its card may be answered on the page itself,
     * and an answer can bring another question up: then the stop stands, to carry on from.
     */
    dealtWith: async (skipped: readonly LeftEmpty[]) => {
      if (state.is !== 'ended' || state.ending.why !== 'asked' || state.closing === true) return;
      const { atSubmit } = state.ending;
      if (atSubmit === undefined) return;
      const asked = state;
      set({ ...asked, closing: true });
      const read = await readsPage?.().catch(() => undefined);
      const over =
        read === undefined ||
        (read.blocker === undefined &&
          untoldOn(read, remembered).length === 0 &&
          theirPart(remembered, DEFAULT_POLICY, every).stillOver(read.elements));
      const answered = new Set(
        read?.elements.flatMap((each) => (isEmpty(each) ? [] : [each.id])) ?? [],
      );
      const left = skipped.filter(({ id }) => id === undefined || !answered.has(id));
      const { submit } = atSubmit;
      const action = { action: 'click', id: submit.id } as const;
      const pause: Pause | undefined =
        left.length > 0 ? { why: 'ready-to-submit', action, left } : atSubmit.pause;
      // With every answer in, one the run sends itself is sent at their "Carry on".
      if (!over || pause === undefined) {
        set(asked);
        return;
      }
      if (!every) {
        void services.totals?.count(`fills finished: ${services.site ?? 'another site'}`);
      }
      set({ is: 'ended', ending: { why: 'paused', pause, element: submit }, lines, planted });
    },
    /**
     * The person said no to the site the run stopped at, as the browser asked them: the run is
     * over there, saying so, and nothing asks for it again. Nothing where it isn't stopped there.
     */
    notAllowed: () => {
      if (state.is !== 'ended' || state.ending.why !== 'paused') return;
      const { pause } = state.ending;
      if (pause.why !== 'site-access') return;
      set({ is: 'ended', ending: { why: 'not-allowed', host: pause.host }, lines, planted });
    },
  };
}
