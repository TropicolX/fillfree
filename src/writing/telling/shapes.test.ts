import { describe, expect, it } from 'vitest';
import { STORY_THEMES } from '../../questions/themes';
import { nextShape, SHAPES, type StoryKind } from './shapes';

/* The orders a story is told in (SPEC 4.14: "Code picks a shape"). */

const KINDS: readonly StoryKind[] = [...STORY_THEMES.map(({ id }) => id), 'any'];

describe('the shapes', () => {
  it('are three at least for each kind of story, each by a name of its own', () => {
    for (const kind of KINDS) {
      const ids = SHAPES[kind].map(({ id }) => id);
      expect(ids.length, kind).toBeGreaterThanOrEqual(3);
      expect(new Set(ids).size, kind).toBe(ids.length);
    }
  });

  it('each tell how it started, what they did and how it ended, once and in that order', () => {
    for (const kind of KINDS)
      for (const { id, steps } of SHAPES[kind])
        expect(
          steps.flatMap(({ from = [] }) => from),
          `${kind}: ${id}`,
        ).toEqual(['started', 'did', 'ended']);
  });

  it('are orders and not sentences: none has a word to copy into an answer', () => {
    for (const kind of KINDS)
      for (const { steps } of SHAPES[kind])
        for (const { say } of steps) {
          expect(say).toMatch(/^[a-z]/u);
          expect(say).not.toMatch(/[.“”"]|\bI\b|\bmy\b/u);
        }
  });
});

describe('the next shape', () => {
  const told = (kind: StoryKind, times: number, story = 'a wet ramp') => {
    const used: string[] = [];
    for (let at = 0; at < times; at += 1) used.push(nextShape(kind, used, story).id);
    return used;
  };

  it('is never the last one, and goes round them all before one comes again', () => {
    for (const kind of KINDS) {
      const count = SHAPES[kind].length;
      const used = told(kind, count * 3);
      expect(new Set(used.slice(0, count)).size, kind).toBe(count);
      for (let at = 1; at < used.length; at += 1) expect(used[at]).not.toBe(used[at - 1]);
      expect(used.slice(count, count * 2)).toEqual(used.slice(0, count));
    }
  });

  it('is by the kind asked about, whatever other kinds were told in', () => {
    const [first] = told('mistake', 1);
    expect(nextShape('mistake', told('helping', 4), 'a wet ramp').id).toBe(first);
  });

  it('starts at another for another story, and at the same for the same one', () => {
    const starts = ['a wet ramp', 'a late ferry', 'a lost key', 'a full deck', 'a broken gate'].map(
      (story) => told('helping', 1, story)[0],
    );
    expect(new Set(starts).size).toBeGreaterThan(1);
    expect(told('helping', 1)).toEqual(told('helping', 1));
  });
});
