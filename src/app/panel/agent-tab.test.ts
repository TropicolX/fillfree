import { describe, expect, it } from 'vitest';
import { MessageError, type Transport } from '../../messaging/protocol';
import type { Field } from '../../page/snapshot/fields';
import { formLocator, navigator, type Going } from './agent-tab';
import type { FrameRead } from './beside';

/* The agent's tab, as the panel drives it: where its form is now, and going somewhere else. */

const TAB = 7;
const question = (id: string): Field => ({
  id,
  kind: 'text',
  label: `Question ${id}`,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

/** Each frame's script answering a read in turn, then nobody, as a tab's frames do. */
const frames =
  (answers: FrameRead[]) =>
  (_tabId: number, notTo: readonly string[]): Promise<FrameRead> => {
    const next = answers.find(({ frame }) => !notTo.includes(frame));
    return next === undefined
      ? Promise.reject(new MessageError('NoReceiver', 'Nothing answered readPage.'))
      : Promise.resolve(next);
  };

const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';

const read = (frame: string, count: number): FrameRead => ({
  frame,
  title: 'Harbour Pilot',
  fields: Array.from({ length: count }, (_, at) => question(`e${String(at + 1)}`)),
  address: 'https://job-boards.greenhouse.io/practicestudio/jobs/4100',
});

describe('where the agent’s form is', () => {
  it('is the frame that read the most questions, with a line to it', async () => {
    const lines: number[] = [];
    const line: Transport = () => Promise.resolve(undefined);
    const locate = formLocator(
      TAB,
      frames([read('page', 0), read('board-form', 3), read('chat', 1)]),
      (tabId) => {
        lines.push(tabId);
        return line;
      },
    );

    const where = await locate();

    expect(where?.frame).toBe('board-form');
    expect(where?.transport).toBe(line);
    expect(lines).toEqual([TAB]);
  });

  it('is nowhere where no script of fillfree’s answers, and none could be put in', async () => {
    const put: number[] = [];
    const locate = formLocator(TAB, frames([]), undefined, (tabId) => {
      put.push(tabId);
      return Promise.resolve(false);
    });

    expect(await locate()).toBeUndefined();
    expect(put).toEqual([TAB]);
  });

  it('on a site the person allowed, puts fillfree’s script in where none answers, and reads again', async () => {
    let isIn = false;
    const reading = (tabId: number, notTo: readonly string[]) =>
      frames(isIn ? [{ ...read('page', 2), address: EMPLOYER }] : [])(tabId, notTo);
    const locate = formLocator(TAB, reading, undefined, () => {
      isIn = true;
      return Promise.resolve(true);
    });

    expect((await locate())?.frame).toBe('page');
  });

  it('puts nothing in where a script of fillfree’s answers', async () => {
    const put: number[] = [];
    const locate = formLocator(TAB, frames([read('board-form', 0)]), undefined, (tabId) => {
      put.push(tabId);
      return Promise.resolve(true);
    });

    expect((await locate())?.frame).toBe('board-form');
    expect(put).toEqual([]);
  });
});

/** A stand-in for the browser's tabs: what it was told, and the events it sends. */
function browserTabs(goes = true) {
  const listeners = new Set<Parameters<Going['onUpdated']['addListener']>[0]>();
  const sent: string[] = [];
  const tabs: Going = {
    update: (_tabId, { url }) => {
      sent.push(url);
      return goes ? Promise.resolve({}) : Promise.reject(new Error('No.'));
    },
    onUpdated: {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
    },
  };
  const tell = (tabId: number, status: string) => {
    for (const listener of [...listeners]) listener(tabId, { status }, { id: tabId });
  };
  return { tabs, sent, tell, listening: () => listeners.size };
}

const NEXT = 'https://job-boards.greenhouse.io/practicestudio/jobs/4100/apply';

describe('going to another address in the tab', () => {
  it('is done once the new page has loaded, not when the old one or another tab finishes', async () => {
    const { tabs, sent, tell, listening } = browserTabs();
    let finished = false;
    const going = navigator(
      TAB,
      tabs,
      () => () => undefined,
    )(NEXT).then((outcome) => {
      finished = true;
      return outcome;
    });
    await Promise.resolve();

    tell(TAB, 'complete');
    tell(TAB + 1, 'loading');
    tell(TAB + 1, 'complete');
    await Promise.resolve();
    expect(finished).toBe(false);
    tell(TAB, 'loading');
    tell(TAB, 'complete');

    expect(await going).toEqual({ done: true });
    expect(sent).toEqual([NEXT]);
    expect(listening()).toBe(0);
  });

  it('isn’t done, with why, when the page takes too long or the browser won’t go', async () => {
    let timeUp: () => void = () => undefined;
    const slow = browserTabs();
    const tooLong = navigator(TAB, slow.tabs, (_ms, then) => {
      timeUp = then;
      return () => undefined;
    })(NEXT);
    slow.tell(TAB, 'loading');
    timeUp();

    expect(await tooLong).toEqual({ done: false, why: 'the page took too long to load' });
    expect(slow.listening()).toBe(0);
    expect(await navigator(TAB, browserTabs(false).tabs, () => () => undefined)(NEXT)).toEqual({
      done: false,
      why: 'the browser would not go there',
    });
  });
});
