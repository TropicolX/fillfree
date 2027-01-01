import { describe, expect, it } from 'vitest';
import { sceneFor } from './scenes';

describe('the kind of scene a question asks for', () => {
  it('differs from one question on a form to the next', () => {
    const question = 'How do you plan a week of crossings?';
    expect([0, 1, 2, 3].map((at) => sceneFor(question, at))).toEqual([
      'decision',
      'wrong',
      'changed',
      'decision',
    ]);
  });

  it('is somebody they helped, where the question is about people', () => {
    for (const question of [
      'How do you mentor junior deckhands while the ferries keep running?',
      'How do you deal with an angry passenger’s family?',
      'How do you work with clients?',
      'How would you support a newly qualified nurse?',
    ]) {
      expect(sceneFor(question, 1), question).toBe('person');
    }
  });

  it('isn’t, where a word for people is part of a tool’s', () => {
    for (const question of [
      'How do you handle client-side caching?',
      'Which client library do you use?',
      'How do you pass a value from a parent component to a child?',
      'How do you estimate tasks relative to each other?',
      'How do you work in a relatively new codebase?',
    ]) {
      expect(sceneFor(question, 1), question).toBe('wrong');
    }
    expect(sceneFor('How do you talk to an angry parent?', 1)).toBe('person');
    expect(sceneFor('How do you tell a relative the news?', 1)).toBe('person');
  });
});
