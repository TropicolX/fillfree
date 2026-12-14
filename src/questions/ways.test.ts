import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { waysFor, waysHeld, waysTask, type ModelWays } from './ways';

/** The person's AI, as a script, and how a page asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps, { id: 'nano', ref: { kind: 'chrome-ai' } });
  const ask = (task: Task<ModelWays>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  return { provider, ask };
}

const URGENT = 'How do you prioritise when everything is urgent?';
const DOES = ['Sort by deadline', 'Ask what matters most', 'Block time for the hard part'];
const USES = ['Keeping a crossing on time', 'Keeping the crew calm'];

describe('ways of working for a how-you-work question', () => {
  it('asks the person’s AI once, with the question as data, and offers what it suggested', async () => {
    const { provider, ask } = theirAi([{ value: { does: DOES, uses: USES } }]);

    expect(await waysFor(URGENT, ask)).toEqual({ does: DOES, uses: USES });
    expect(provider.requests).toHaveLength(1);
    const sent = JSON.stringify(provider.requests[0]);
    expect(sent).toContain('page_content');
    expect(sent).toContain(URGENT);
  });

  it('offers none where the request fails, and the card asks how they do it in a line', async () => {
    const { ask } = theirAi([
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);

    expect(await waysFor(URGENT, ask)).toEqual({ does: [], uses: [] });
  });

  it('is a light task, in Usage as “Suggest ways of working”', () => {
    const task = waysTask(URGENT);

    expect(task.name).toBe('suggest ways of working');
    expect(task.needs.structured).toBe(true);
    expect(task.needs.inputTokens).toBeLessThan(500);
  });
});

describe('what of the ways the card offers', () => {
  it('each a few words that follow “I”, said once, four at most, never the question or “Not really”', () => {
    expect(
      waysHeld(
        {
          does: [
            '  I sort   by deadline. ',
            'sort by deadline',
            '',
            URGENT,
            'Not really',
            'Sorting by what’s due first',
            'a thing to do so long that it reads as a whole sentence',
            'Ask what matters most',
            'Block time for the hard part',
            'Say no to the rest',
            'Past the fourth',
          ],
          uses: ['Keeping a crossing on time', 'keeping a crossing on time', 'Not really'],
        },
        URGENT,
      ),
    ).toEqual({
      does: [
        'Sort by deadline',
        'Ask what matters most',
        'Block time for the hard part',
        'Say no to the rest',
      ],
      uses: ['Keeping a crossing on time'],
    });
  });

  it('keeps a thing to do whose verb only ends in “ing”', () => {
    expect(
      waysHeld(
        { does: ['Bring the crew in early', 'String the jobs into one list'], uses: [] },
        URGENT,
      ).does,
    ).toEqual(['Bring the crew in early', 'String the jobs into one list']);
  });

  it('keeps only uses that read after “for”: a leading “For” taken off, each starting with an “ing” word', () => {
    expect(
      waysHeld(
        {
          does: DOES,
          uses: [
            'To keep the crew calm',
            'For keeping a crossing on time',
            'so nothing is missed',
            'meeting the tide',
            'Bring the ferry in on time',
          ],
        },
        URGENT,
      ).uses,
    ).toEqual(['Keeping a crossing on time', 'Meeting the tide']);
  });

  it('offers nothing where fewer than two things to do are left, its uses neither', () => {
    expect(
      waysHeld({ does: ['Sorting by deadline', 'Ask what matters most'], uses: USES }, URGENT),
    ).toEqual({ does: [], uses: [] });
  });
});
