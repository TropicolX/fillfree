import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hub, ROUND_OVER, type Answer } from './hub';

const SECOND = 1000;
const going = () => new AbortController().signal;

let hub: Hub;
beforeEach(() => {
  vi.useFakeTimers();
  hub = new Hub();
});
afterEach(() => {
  vi.useRealTimers();
});

/** fillfree's side: the same question again until there's an answer, or it's stopped. */
function asks(id: string, text = `Question ${id}`, schema?: object) {
  const asked: { answer?: Answer; stopped: boolean } = { stopped: false };
  const again = async (): Promise<void> => {
    const answer = await hub.ask({ id, text, ...(schema && { schema }) }, 20 * SECOND);
    if (answer !== undefined) asked.answer = answer;
    else if (!asked.stopped) await again();
  };
  void again();
  return asked;
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('a question', () => {
  it('goes to Claude as it waits, and its answer back to fillfree', async () => {
    const next = hub.next('one', going());
    const asked = asks('a', 'Why this job?');
    expect(await next).toBe(
      'Request a.\n\nWhy this job?\n\nWrite the answer, then call save_answer with id "a" and the answer as "text".',
    );
    expect(asked.answer).toBeUndefined();
    expect(hub.save('one', 'a', { text: 'Because of the boats.' })).toEqual({
      words: 'Saved. Call next_request now.',
      again: false,
    });
    await settle();
    expect(asked.answer).toEqual({ is: 'answered', text: 'Because of the boats.' });
  });

  it('waits for hours while nobody’s there, and is asked as soon as somebody is', async () => {
    const asked = asks('a');
    await vi.advanceTimersByTimeAsync(5 * 60 * 60 * SECOND);
    expect(await hub.next('one', going())).toContain('Question a');
    hub.save('one', 'a', { text: 'Yes.' });
    await settle();
    expect(asked.answer).toEqual({ is: 'answered', text: 'Yes.' });
  });

  it('comes along with the word that the one before it is saved', async () => {
    asks('a');
    asks('b');
    await hub.next('one', going());
    const { words } = hub.save('one', 'a', { text: 'Yes.' });
    expect(words).toContain('Saved.');
    expect(words).toContain('Question b');
    expect(hub.save('one', 'b', { text: 'No.' }).words).toBe('Saved. Call next_request now.');
  });

  it('is given again where it was passed over, and fails after two', async () => {
    const asked = asks('a');
    expect(await hub.next('one', going())).toContain('Question a');
    expect(await hub.next('one', going())).toContain('Question a');
    const wait = new AbortController();
    const third = hub.next('one', wait.signal);
    await settle();
    expect(asked.answer).toEqual({ is: 'failed', why: 'unanswered' });
    wait.abort();
    expect(await third).toBeUndefined();
  });

  it('goes to another session where the one that had it has gone quiet or ended', async () => {
    const asked = asks('a');
    await hub.next('one', going());
    const second = hub.next('two', going());
    await vi.advanceTimersByTimeAsync(80 * SECOND);
    await expect(Promise.race([second, Promise.resolve('still waiting')])).resolves.toBe(
      'still waiting',
    );
    // fillfree asks after it every twenty seconds, and then it's looked at again.
    await vi.advanceTimersByTimeAsync(40 * SECOND);
    expect(await second).toContain('Question a');
    hub.save('two', 'a', { text: 'Yes.' });
    await settle();
    expect(asked.answer).toEqual({ is: 'answered', text: 'Yes.' });

    asks('b');
    await hub.next('three', going());
    const fourth = hub.next('four', going());
    hub.left('three');
    expect(await fourth).toContain('Question b');
  });

  it('fails where two sessions in a row ended with it, rather than going round for ever', async () => {
    const asked = asks('a');
    await hub.next('one', going());
    hub.left('one');
    expect(await hub.next('two', going())).toContain('Question a');
    hub.left('two');
    await settle();
    expect(asked.answer).toEqual({ is: 'failed', why: 'unanswered' });
  });

  it('is dropped once it’s stopped, and so is an answer that comes after', async () => {
    const asked = asks('a');
    await hub.next('one', going());
    asked.stopped = true;
    hub.cancel('a');
    expect(hub.save('one', 'a', { text: 'Too late.' }).words).toContain('That request is over');
    await settle();
    expect(asked.answer).toBeUndefined();
  });

  it('is let go once nobody asks after it', async () => {
    const asked = asks('a');
    asked.stopped = true;
    await vi.advanceTimersByTimeAsync(70 * SECOND);
    const wait = new AbortController();
    const next = hub.next('one', wait.signal);
    wait.abort();
    expect(await next).toBeUndefined();
  });

  it('isn’t given along with a word once nobody asks after it', async () => {
    const left = ['a', 'b', 'c'].map((id) => asks(id));
    await hub.next('one', going());
    for (const each of left) each.stopped = true;
    // The last ask of each ends in twenty seconds, and forty after that it’s taken as given up.
    await vi.advanceTimersByTimeAsync(61 * SECOND);
    expect(hub.save('one', 'a', { text: 'Yes.' }).words).not.toContain('Question');
  });

  it('asked for again under the same id is the same one', async () => {
    const [first, second] = [asks('a'), asks('a')];
    await hub.next('one', going());
    expect(hub.save('one', 'a', { text: 'Yes.' }).words).toBe('Saved. Call next_request now.');
    await settle();
    expect([first.answer, second.answer]).toEqual([
      { is: 'answered', text: 'Yes.' },
      { is: 'answered', text: 'Yes.' },
    ]);
  });
});

describe('an answer with a shape', () => {
  const SHAPE = {
    type: 'object',
    properties: { fit: { type: 'integer' } },
    required: ['fit'],
  };

  it('is asked for by its schema and given as a value', async () => {
    const asked = asks('a', 'How well does it fit?', SHAPE);
    expect(await hub.next('one', going())).toContain(JSON.stringify(SHAPE));
    hub.save('one', 'a', { value: { fit: 82 } });
    await settle();
    expect(asked.answer).toEqual({ is: 'answered', value: { fit: 82 } });
  });

  it('is taken as the JSON’s own text too', async () => {
    const asked = asks('a', 'How well does it fit?', SHAPE);
    await hub.next('one', going());
    hub.save('one', 'a', { text: '{"fit": 82}' });
    await settle();
    expect(asked.answer).toEqual({ is: 'answered', value: { fit: 82 } });
  });

  it('is asked for once more where it doesn’t fit, and fails where it doesn’t again', async () => {
    const asked = asks('a', 'How well does it fit?', SHAPE);
    await hub.next('one', going());
    expect(hub.save('one', 'a', { value: {} })).toEqual({
      words: 'That doesn’t fit: "value".fit is missing. Save it again, put right.',
      again: true,
    });
    expect(hub.save('one', 'a', { value: { fit: 'well' } }).again).toBe(false);
    await settle();
    expect(asked.answer).toEqual({ is: 'failed', why: 'shape' });
  });
});

describe('a round', () => {
  const answer = async (id: string) => {
    asks(id);
    expect(await hub.next('one', going())).toContain(`Question ${id}`);
    hub.save('one', id, { text: 'Yes.' });
    await settle();
  };

  it('is over after eight, as the next one is asked for, and then starts again', async () => {
    for (let n = 1; n <= 8; n += 1) await answer(String(n));
    expect(await hub.next('one', going())).toBe(ROUND_OVER);
    await answer('9');
  });

  it('goes on past its end while one is waiting, to thirty at most', async () => {
    for (let n = 1; n <= 40; n += 1) asks(String(n));
    await hub.next('one', going());
    let words = '';
    let done = 0;
    do {
      done += 1;
      ({ words } = hub.save('one', String(done), { text: 'Yes.' }));
    } while (words.includes('Question'));
    expect(done).toBe(30);
    expect(await hub.next('one', going())).toBe(ROUND_OVER);
  });
});

describe('how Claude stands', () => {
  it('waiting, writing, stopped partway, between two rounds, and away', async () => {
    expect(hub.standing()).toBe('away');
    const wait = new AbortController();
    const next = hub.next('one', wait.signal);
    expect(hub.standing()).toBe('waiting');
    asks('a');
    await next;
    expect(hub.standing()).toBe('writing');
    await vi.advanceTimersByTimeAsync(91 * SECOND);
    expect(hub.standing()).toBe('stopped');
    hub.save('one', 'a', { text: 'Yes.' });
    expect(hub.standing()).toBe('between');
    await vi.advanceTimersByTimeAsync(46 * SECOND);
    expect(hub.standing()).toBe('away');
  });

  it('still writing where the one it has was stopped, though it was last heard from long ago', async () => {
    const next = hub.next('one', going());
    await vi.advanceTimersByTimeAsync(600 * SECOND);
    asks('a').stopped = true;
    await next;
    await vi.advanceTimersByTimeAsync(5 * SECOND);
    hub.cancel('a');
    expect(hub.standing()).toBe('writing');
    asks('b');
    expect(hub.standing()).toBe('writing');
    // The next one comes along with the word that the stopped one is over.
    hub.save('one', 'a', { text: 'Yes.' });
    expect(hub.standing()).toBe('between');
    expect(await hub.next('one', going())).toContain('Question b');
  });

  it('still writing where nobody asks after the one it has', async () => {
    const next = hub.next('one', going());
    await vi.advanceTimersByTimeAsync(600 * SECOND);
    asks('a').stopped = true;
    await next;
    await vi.advanceTimersByTimeAsync(75 * SECOND);
    asks('b');
    expect(hub.standing()).toBe('writing');
  });

  it('stopped where it’s never heard from again, till it ends or another one comes', async () => {
    const quiet = async (holder: string, id: string) => {
      const next = hub.next(holder, going());
      asks(id).stopped = true;
      await next;
      hub.cancel(id);
      await vi.advanceTimersByTimeAsync(91 * SECOND);
      expect(hub.standing()).toBe('stopped');
    };
    await quiet('one', 'a');
    hub.left('one');
    expect(hub.standing()).toBe('away');

    await quiet('two', 'b');
    const wait = new AbortController();
    const next = hub.next('three', wait.signal);
    wait.abort();
    await next;
    expect(hub.standing()).toBe('away');
  });

  it('writing again where what it saved didn’t fit', async () => {
    asks('a', 'How many?', { type: 'object', required: ['count'] });
    await hub.next('one', going());
    await vi.advanceTimersByTimeAsync(80 * SECOND);
    expect(hub.save('one', 'a', { value: {} }).again).toBe(true);
    await vi.advanceTimersByTimeAsync(80 * SECOND);
    expect(hub.standing()).toBe('writing');
  });

  it('away at once where the wait was stopped in Claude', async () => {
    const wait = new AbortController();
    const next = hub.next('one', wait.signal);
    wait.abort();
    await next;
    expect(hub.standing()).toBe('away');
  });

  it('has one wait for each session, and says so to a second', async () => {
    void hub.next('one', going());
    expect(await hub.next('one', going())).toContain('already waiting');
  });
});

describe('a session about to start', () => {
  it('is one too many while another waits', () => {
    expect(hub.isOneTooMany()).toBe(false);
    void hub.next('one', going());
    expect(hub.isOneTooMany()).toBe(true);
    expect(hub.isOneTooMany()).toBe(true);
  });

  it('is let through at a second try while another may be writing, as that one may be gone', async () => {
    asks('a');
    await hub.next('one', going());
    expect(hub.isOneTooMany()).toBe(true);
    expect(hub.isOneTooMany()).toBe(false);
    await vi.advanceTimersByTimeAsync(91 * SECOND);
    expect(hub.standing()).toBe('stopped');
    expect(hub.isOneTooMany()).toBe(false);
  });
});

it('turned off, ends Claude’s waits with the word to end', async () => {
  const next = hub.next('one', going());
  hub.close('Turned off.');
  expect(await next).toBe('Turned off.');
});
