import type { SettingsRepository } from '../../storage/settings';
import { live, type Live } from '../live';

/*
 * Starting and stopping the agent's queue from the Applications page (SPEC 4.9).
 * Start turns it on and tells the background; Stop turns it off, which stops what's under way.
 * In Chrome and Edge, Start first asks to keep the computer awake while it runs: from the press
 * itself, before anything is awaited, as a browser asks only while it handles the person's input.
 */

/** The queue's controls, as the page uses them. */
export interface QueueControl {
  /** Whether the queue is on, kept read. */
  on: Live<boolean>;
  start: () => void;
  /**
   * Turns it on once `first` is done, as an application the person carried on is waiting its
   * turn before the runner looks; not where `first` fails. It doesn't ask to keep the computer
   * awake: Start asked, and a no there isn't asked again at every application carried on.
   */
  resume: (first: Promise<unknown>) => void;
  stop: () => void;
  /** Whether the computer is kept awake while the queue runs: never in Firefox. */
  keptAwake: () => Promise<boolean>;
}

/** The browser's parts the controls use, as far as they go. */
export interface ControlBrowser {
  permissions: {
    request: (permissions: { permissions: 'power'[] }) => Promise<boolean>;
    contains: (permissions: { permissions: 'power'[] }) => Promise<boolean>;
  };
  /** Chrome's and Edge's power API; Firefox has none. */
  power?: unknown;
  /** Tells the background to look at the queue now. */
  tell: () => Promise<unknown>;
}

export function queueControl(
  settings: Pick<SettingsRepository, 'get' | 'set'>,
  browser: ControlBrowser,
): QueueControl {
  const turn = (on: boolean) => {
    void settings
      .set('queueOn', on)
      .then(browser.tell)
      .catch(() => undefined);
  };
  return {
    on: live(() => settings.get('queueOn'), false),
    start: () => {
      // Asked first, while the press still counts as the person's (SPEC 2.7). A no, or a
      // browser with no power API, leaves the queue to run all the same.
      if (browser.power !== undefined) {
        void browser.permissions.request({ permissions: ['power'] }).catch(() => false);
      }
      void settings.set('queueCountsFrom', Date.now()).catch(() => undefined);
      turn(true);
    },
    resume: (first) => {
      first.then(
        () => {
          turn(true);
        },
        () => undefined,
      );
    },
    stop: () => {
      turn(false);
    },
    keptAwake: async () =>
      browser.power !== undefined &&
      (await browser.permissions.contains({ permissions: ['power'] }).catch(() => false)),
  };
}
