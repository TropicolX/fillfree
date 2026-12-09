import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { viewsFor, viewsHeld, type ModelViews } from './views';

/** The person's AI, as a script, and how a page asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps, { id: 'nano', ref: { kind: 'chrome-ai' } });
  const ask = (task: Task<ModelViews>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  return { provider, ask };
}

const PAIRING = 'What is your take on pair programming?';

describe('views for an opinion question', () => {
  it('asks the person’s AI once, with the question as data, and offers what it suggested', async () => {
    const { provider, ask } = theirAi([
      { value: { views: ['For it, with limits', 'Best for hard bugs', 'Not for every task'] } },
    ]);

    expect(await viewsFor(PAIRING, ask)).toEqual([
      'For it, with limits',
      'Best for hard bugs',
      'Not for every task',
    ]);
    expect(provider.requests).toHaveLength(1);
    expect(JSON.stringify(provider.requests[0])).toContain('page_content');
  });

  it('asks for views that say nothing of their gender, in any language', async () => {
    const { provider, ask } = theirAi([{ value: { views: ['A favor, con límites'] } }]);

    await viewsFor('¿Qué opinas de programar en pareja?', ask);
    expect(JSON.stringify(provider.requests[0])).toContain(
      'Where a word about the person would show their gender, as Spanish \\"convencido\\" or \\"convencida\\" would, word it so it doesn’t.',
    );
  });

  it('offers none where the request fails, and the card asks for their view in a line', async () => {
    const { ask } = theirAi([
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);

    expect(await viewsFor(PAIRING, ask)).toEqual([]);
  });
});

describe('what of the views the card offers', () => {
  it('each a few words, said once, four at most, and never the question or its own way out', () => {
    expect(
      viewsHeld(
        [
          '  For it,   with limits ',
          'for it, with limits',
          '',
          'What is your take on pair programming?',
          'Something else',
          'a view so long that it reads as a whole paragraph rather than a choice to tap',
          'Best for hard bugs',
          'Not for every task',
          'Only with a timer',
          'Past the fourth',
        ],
        PAIRING,
      ),
    ).toEqual([
      'For it, with limits',
      'Best for hard bugs',
      'Not for every task',
      'Only with a timer',
    ]);
  });
});
