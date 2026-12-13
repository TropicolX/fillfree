import type { Held } from '../tracker/held';
import { HAND_WAIT } from './contract';
import { sendingPress } from './fill/actions';
import { sentOf } from './fill/handovers';

/*
 * The person's own send of an application on a board's page (SPEC 4.11): a press of a button
 * that may send it, then this page, or the one the tab moves to, saying it went. fillfree's
 * script only listens, and writes nothing to the page (SPEC 2.6). The browser marks a click a
 * script makes as not the person's, so the agent's own presses never count as theirs. A form's
 * `submit` is the browser's own whoever pressed, so it says nothing of who did. The press
 * is kept by the background for the tab, as a submit that moves the tab on takes this page, and
 * this script, with it.
 */

/** Between two looks at whether the page says it went. */
const LOOK_STEP = 500;

/** What the script tells the background, and asks it. */
export interface HandSendsLine {
  /** The person pressed a button that may send the application, here, with what the form held. */
  pressed: (at: { address: string; title: string } & Held) => Promise<unknown>;
  /** How many milliseconds more this page is watched, from a press before it: 0 for none. */
  watchFor: () => Promise<number>;
  /** The page said it went. */
  went: () => Promise<unknown>;
}

/**
 * Watches the page for the person's own send: after their press of a send, and after a press
 * before this page in its tab, it looks for the page saying it went until the wait is up, and
 * says so once. Words that were there at the press say nothing of it. What the form held is
 * read at the press (`read`), as a submit can take the form away. Returns how to stop.
 */
export function watchHandSends(
  page: Document,
  line: HandSendsLine,
  read: () => Held,
  { step = LOOK_STEP, wait = HAND_WAIT }: { step?: number; wait?: number } = {},
): () => void {
  const view = page.defaultView ?? window;
  let timer: number | undefined;
  let until = 0;
  const stop = () => {
    view.clearInterval(timer);
    timer = undefined;
  };
  const look = () => {
    if (Date.now() >= until) {
      stop();
    } else if (sentOf(page) === 'sent') {
      stop();
      void line.went().catch(() => undefined);
    }
  };
  const watch = (ms: number) => {
    until = Math.max(until, Date.now() + ms);
    timer ??= view.setInterval(look, step);
  };
  const pressed = (event: Event) => {
    if (!event.isTrusted || !sendingPress(event.composedPath()[0]) || sentOf(page) === 'sent') {
      return;
    }
    const at = { address: page.location.href, title: page.title };
    void line.pressed({ ...at, ...read() }).catch(() => undefined);
    watch(wait);
  };
  // Heard on the way down to what was pressed, so a site that stops it on the way up can't hide it.
  page.addEventListener('click', pressed, true);
  line
    .watchFor()
    .then((ms) => {
      if (ms > 0) watch(ms);
    })
    .catch(() => undefined);
  return () => {
    page.removeEventListener('click', pressed, true);
    stop();
  };
}
