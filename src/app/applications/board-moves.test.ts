import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { ApplicationRecord, type Stage } from '../../tracker/record';
import type { ToastMessage } from '../../ui/components/Toast';
import { moveCard, type Moving, type Settled } from './board-moves';

/* A card moved on the board: what it says, where focus follows it, and "Undo". */

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

const standing = (stage: Stage) =>
  ApplicationRecord.parse({
    id: 'r1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://jobs.lever.co/northwind/1/apply',
    title: 'Fleet Planner',
    stage,
    by: 'panel',
  });

/** What the board was told, in order. */
function heard() {
  const said: ToastMessage[] = [];
  const settled: Settled[] = [];
  const unkept: true[] = [];
  return {
    said,
    settled,
    unkept,
    to: {
      say: (each: ToastMessage) => {
        said.push(each);
      },
      settled: (at: Settled) => {
        settled.push(at);
      },
      unkept: () => {
        unkept.push(true);
      },
    },
  };
}

/** Moves that work, with `putBack` answering each time as `back` says, in turn. */
function moving(...back: (boolean | Error)[]): Moving & { putBacks: number } {
  const done = {
    putBacks: 0,
    move: (_id: string, to: Stage) =>
      Promise.resolve({ before: standing('saved'), after: standing(to) }),
    putBack: () => {
      done.putBacks += 1;
      const answer = back.shift() ?? true;
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
  return done;
}

describe('a card moved on the board', () => {
  it('says where it went, and focus follows it there; Undo puts it back, and focus follows', async () => {
    const { said, settled, to } = heard();
    await moveCard(moving(), 'r1', 'screening', to);

    expect(said.map(({ text }) => text)).toEqual(['Moved to Screening.']);
    expect(settled).toEqual([{ id: 'r1', stage: 'screening' }]);
    await said[0]?.undo?.();
    expect(settled).toEqual([
      { id: 'r1', stage: 'screening' },
      { id: 'r1', stage: 'saved' },
    ]);
    expect(said).toHaveLength(1);
  });

  it('marks an Offer’s word, the search’s best day, and no other stage’s', async () => {
    const { said, to } = heard();
    await moveCard(moving(), 'r1', 'offer', to);
    await moveCard(moving(), 'r1', 'interviewing', to);
    await moveCard(moving(), 'r1', 'rejected', to);

    expect(said.map(({ text, marked }) => [text, marked])).toEqual([
      ['Moved to Offer.', 'Offer.'],
      ['Moved to Interviewing.', undefined],
      ['Moved to Rejected.', undefined],
    ]);
  });

  it('has Undo done only once the card shows back in its place', async () => {
    const said: ToastMessage[] = [];
    let arrive = (): void => undefined;
    await moveCard(moving(), 'r1', 'offer', {
      say: (each) => {
        said.push(each);
      },
      settled: ({ stage }) =>
        stage === 'saved'
          ? new Promise<void>((resolve) => {
              arrive = resolve;
            })
          : undefined,
    });
    let done = false;
    void Promise.resolve(said[0]?.undo?.()).then(() => {
      done = true;
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(done).toBe(false);
    arrive();
    await vi.waitFor(() => {
      expect(done).toBe(true);
    });
  });

  it('stays where it was and says so with its code, with the cause logged, where it can’t be kept', async () => {
    const { said, settled, unkept, to } = heard();
    await moveCard(
      { ...moving(), move: () => Promise.reject(new Error('The database is closed.')) },
      'r1',
      'offer',
      to,
    );

    expect(said).toEqual([{ text: 'fillfree couldn’t move it. Try again. Code E154.' }]);
    expect(settled).toEqual([]);
    // Told, so focus can go back to the card where it is.
    expect(unkept).toEqual([true]);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a move on the board couldn’t be kept',
    });
  });

  it('says nothing where the application is gone from the tracker', async () => {
    const { said, settled, to } = heard();
    await moveCard({ ...moving(), move: () => Promise.resolve(undefined) }, 'r1', 'offer', to);

    expect(said).toEqual([]);
    expect(settled).toEqual([]);
  });

  it('leaves it with Undo where it changed after the move, and says why', async () => {
    const { said, settled, to } = heard();
    await moveCard(moving(false), 'r1', 'rejected', to);
    await said[0]?.undo?.();

    expect(said.map(({ text }) => text)).toEqual([
      'Moved to Rejected.',
      'It changed after the move, so it stays where it is.',
    ]);
    expect(said[1]?.undo).toBeUndefined();
    expect(settled).toEqual([{ id: 'r1', stage: 'rejected' }]);
  });

  it('says so with its code where Undo can’t put it back, and its Undo tries again', async () => {
    const { said, settled, to } = heard();
    const moves = moving(new Error('The database is closed.'), true);
    await moveCard(moves, 'r1', 'withdrawn', to);
    await said[0]?.undo?.();

    expect(said[1]?.text).toBe('fillfree couldn’t put it back. Try again. Code E155.');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a move on the board couldn’t be undone',
    });
    await said[1]?.undo?.();
    expect(moves.putBacks).toBe(2);
    expect(settled.at(-1)).toEqual({ id: 'r1', stage: 'saved' });
  });
});
