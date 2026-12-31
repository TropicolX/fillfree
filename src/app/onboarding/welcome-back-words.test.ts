import { describe, expect, it } from 'vitest';
import { broughtBack, hasToReconnect } from './welcome-back-words';

describe('what a backup brought back', () => {
  const none = { applications: 0, answers: 0, stories: 0, documents: 0, jobs: 0 };

  it('has a row for each it had any of', () => {
    expect(
      broughtBack({ applications: 12, answers: 38, stories: 6, documents: 3, jobs: 1903 }),
    ).toEqual([
      { label: 'Applications', count: 12 },
      { label: 'Answers', count: 38 },
      { label: 'Stories', count: 6 },
      { label: 'Documents', count: 3 },
      { label: 'Jobs', count: 1903 },
    ]);
    expect(broughtBack({ ...none, jobs: 1 })).toEqual([{ label: 'Jobs', count: 1 }]);
    expect(broughtBack(none)).toEqual([]);
  });

  it('has none for its jobs where the job board’s are counted', () => {
    expect(broughtBack({ ...none, stories: 2, jobs: 1903 }, true)).toEqual([
      { label: 'Stories', count: 2 },
    ]);
  });
});

it('an AI has to be connected again where it had a key or a sign-in, whichever is the default', () => {
  expect(hasToReconnect([{ kind: 'gemini' }])).toBe(true);
  expect(hasToReconnect([{ kind: 'chatgpt' }])).toBe(true);
  expect(hasToReconnect([{ kind: 'ollama' }, { kind: 'openrouter' }])).toBe(true);
  expect(hasToReconnect([{ kind: 'chrome-ai' }, { kind: 'ollama' }])).toBe(false);
  expect(hasToReconnect([])).toBe(false);
});
