import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';

/*
 * Strips of what moves (SPEC 5, "Every screen and key state ... is screenshotted"): a press shot
 * before, at fixed times after it, and once it has settled, each frame a picture in the strip's
 * own folder, named in order with what it shows ("0-before.png", "1-80ms.png", ...
 * "5-settled.png"), so a strip can be laid out as a recording would without knowing its times.
 */

export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the window round `target`, `pad` pixels out, as tall as `height` if given. */
export async function around(target: Locator, pad: number, height?: number): Promise<Clip> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('Nothing to frame.');
  const size = target.page().viewportSize() ?? { width: 1440, height: 900 };
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    width: Math.min(size.width - x, box.width + 2 * pad),
    height: Math.min(size.height - y, height ?? box.height + 2 * pad),
  };
}

/** A strip: where its frames go and what each is cut to (the whole window if no clip). */
export interface Strip {
  page: Page;
  folder: string;
  name: string;
  clip?: Clip | undefined;
}

/** What the page keeps between the steps of a strip. */
interface Held {
  animations: Animation[];
  pressed: number;
  frozenFor: number;
  freezeAt: (at: number) => Promise<void>;
  run: () => void;
}

declare global {
  interface Window {
    strip?: Held;
  }
}

/** The pointer moved to the window's corner, over nothing. */
async function park(page: Page) {
  const size = page.viewportSize() ?? { width: 1440, height: 900 };
  await page.mouse.move(size.width - 4, size.height - 4);
}

/** Every animation that ends, ended: a menu just opened, a row the pointer just left. */
async function still(page: Page) {
  await park(page);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((each) => Number.isFinite(each.effect?.getComputedTiming().endTime ?? Infinity))
        .map((each) => each.finished.catch(() => undefined)),
    ),
  );
}

/**
 * Ready for a strip's first frame: the note a strip before it left let go, so the frame shows only
 * what this press starts from, and the page still.
 */
async function rest(page: Page) {
  const notes = page.getByRole('region', { name: 'notifications' }).getByRole('button', {
    name: 'Dismiss',
  });
  const left = await notes.all();
  for (const note of left) await note.click();
  if (left.length > 0) await notes.first().waitFor({ state: 'detached' });
  await still(page);
}

/** Two frames drawn: what was set before it is on screen. */
function drawn(page: Page) {
  return page.evaluate(
    () =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(done));
      }),
  );
}

/** Shoots the strip's frames in order, each named with its place and what it shows. */
function camera(strip: Strip) {
  let index = 0;
  const folder = join(strip.folder, strip.name);
  return async (label: string) => {
    await mkdir(folder, { recursive: true });
    await strip.page.screenshot({
      path: join(folder, `${String(index)}-${label}.png`),
      ...(strip.clip === undefined ? {} : { clip: strip.clip }),
    });
    index += 1;
  };
}

const ms = (time: number) => `${String(time)}ms`;

/**
 * A press with every animation it starts held at each time and shot, then let finish. For what
 * moves only by its own animations: an entrance, a glide, a menu opening. A press that starts
 * none has no frames between before and settled.
 */
export async function moment(strip: Strip, act: () => Promise<void>, times: readonly number[]) {
  const { page } = strip;
  const shoot = camera(strip);
  await rest(page);
  await shoot('before');
  const pressed = await page.evaluate(() => Number(document.timeline.currentTime ?? 0));
  await act();
  // What the press starts may start a frame or two after it, once what it changed has drawn.
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .some(
            (each) =>
              each.playState === 'running' &&
              Number.isFinite(each.effect?.getComputedTiming().endTime ?? Infinity),
          ),
      undefined,
      { timeout: 3000, polling: 'raf' },
    )
    .catch(() => undefined);
  // And what comes of it a frame or two later still, as a menu closes and then its choice moves
  // the page: all of it is put back to the press before the first frame's shot.
  await drawn(page);
  const held = await page.evaluate((since) => {
    // Only what the press started: an entrance that ended and holds its last frame is listed too.
    const animations = document
      .getAnimations()
      .filter(
        (each) =>
          Number.isFinite(each.effect?.getComputedTiming().endTime ?? Infinity) &&
          each.playState !== 'finished' &&
          (each.startTime === null || Number(each.startTime) >= since - 1),
      );
    for (const each of animations) each.pause();
    window.strip = {
      animations,
      pressed: 0,
      frozenFor: 0,
      freezeAt: () => Promise.resolve(),
      run: () => undefined,
    };
    return animations.length;
  }, pressed);
  // A change with nothing that moves is shown as it is: before, and settled.
  for (const time of held > 0 ? times : []) {
    await page.evaluate((at) => {
      for (const each of window.strip?.animations ?? []) each.currentTime = at;
    }, time);
    await drawn(page);
    await shoot(ms(time));
  }
  await page.evaluate(() => {
    for (const each of window.strip?.animations ?? []) each.finish();
  });
  await page.waitForTimeout(1200);
  await still(page);
  await shoot('settled');
}

/**
 * A press shot in real time: the page frozen at each time after it (its animations paused, its
 * timers held back), shot, then let run on with what each timer had left. For a change a timer
 * ends, as a ticked step's time in its row, whose glides start only once it's gone: scrubbing the
 * press's own animations would show the row faded in its slot and never what follows.
 */
export async function live(strip: Strip, act: () => Promise<void>, times: readonly number[]) {
  const { page } = strip;
  const shoot = camera(strip);
  await rest(page);
  await shoot('before');
  await page.evaluate(() => {
    interface Timer {
      run: () => void;
      due: number;
    }
    const set = window.setTimeout.bind(window);
    const clear = window.clearTimeout.bind(window);
    // Each timer is kept under the id handed out, so the page's own clearTimeout still finds it.
    const timers = new Map<number, Timer>();
    const real = new Map<number, number>();
    let next = 1_000_000;
    // While frozen, no timer runs: one set then waits for the page to run on, as if set as it
    // froze, and one cleared then is gone.
    let frozen = false;
    let frozenAt = 0;
    let paused: Animation[] = [];
    const start = (id: number, timer: Timer, wait: number) => {
      real.set(
        id,
        set(() => {
          timers.delete(id);
          real.delete(id);
          timer.run();
        }, wait),
      );
    };
    const later = (handler: TimerHandler, wait = 0, ...args: unknown[]): number => {
      next += 1;
      const run = () => {
        if (typeof handler === 'function') {
          Reflect.apply(handler, window, args);
        }
      };
      const timer = { run, due: (frozen ? frozenAt : performance.now()) + wait };
      timers.set(next, timer);
      if (!frozen) start(next, timer, wait);
      return next;
    };
    const forget = (id?: number) => {
      if (id === undefined) return;
      if (!timers.delete(id)) {
        clear(id);
        return;
      }
      const inner = real.get(id);
      if (inner !== undefined) clear(inner);
      real.delete(id);
    };
    Object.assign(window, { setTimeout: later, clearTimeout: forget });
    const held: Held = {
      animations: [],
      pressed: Number.POSITIVE_INFINITY,
      frozenFor: 0,
      freezeAt: (at) =>
        new Promise((done) => {
          const look = () => {
            if (performance.now() - held.pressed - held.frozenFor < at) {
              requestAnimationFrame(look);
              return;
            }
            frozen = true;
            frozenAt = performance.now();
            paused = document.getAnimations().filter((each) => each.playState === 'running');
            for (const each of paused) each.pause();
            for (const [id, inner] of real) {
              clear(inner);
              real.delete(id);
            }
            done();
          };
          requestAnimationFrame(look);
        }),
      run: () => {
        frozen = false;
        const now = performance.now();
        held.frozenFor += now - frozenAt;
        for (const [id, timer] of timers) {
          timer.due += now - frozenAt;
          start(id, timer, Math.max(0, timer.due - now));
        }
        for (const each of paused) each.play();
        paused = [];
      },
    };
    window.strip = held;
    // Timed from the press itself, or from the first key for one made from the keyboard.
    const pressed = () => {
      held.pressed = Math.min(held.pressed, performance.now());
    };
    addEventListener('pointerdown', pressed, { capture: true, once: true });
    addEventListener('keydown', pressed, { capture: true, once: true });
  });
  await act();
  for (const time of times) {
    await page.evaluate((at) => window.strip?.freezeAt(at), time);
    await shoot(ms(time));
    await page.evaluate(() => {
      window.strip?.run();
    });
  }
  await page.waitForTimeout(1200);
  await still(page);
  await shoot('settled');
}
