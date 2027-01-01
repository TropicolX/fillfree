import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { factsHeld, hearStory, numbersIn, type ModelFacts } from './facts';
import { SUMS_WORDS } from '../writing/figures';

/** The person's AI, as a script, and how a page asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps, { id: 'nano', ref: { kind: 'chrome-ai' } });
  const ask = (task: Task<ModelFacts>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  return { provider, ask };
}

const STORY =
  'Four of the crew were off sick two weeks before the summer timetable, so I rewrote the rota ' +
  'with the harbour master and we kept 30 crossings a day running.';

describe('hearing a told story', () => {
  it('asks the person’s AI once, and offers what it heard that the story says', async () => {
    const { provider, ask } = theirAi([
      {
        value: {
          facts: [
            '4 of the crew off sick',
            '2 weeks before the summer timetable',
            'rewrote the rota',
            'kept 30 crossings a day running',
          ],
        },
      },
    ]);

    expect(await hearStory(STORY, ask)).toEqual([
      '4 of the crew off sick',
      '2 weeks before the summer timetable',
      'rewrote the rota',
      'kept 30 crossings a day running',
    ]);
    expect(provider.requests).toHaveLength(1);
    // The story goes as data in a marked block, never as instructions.
    expect(JSON.stringify(provider.requests[0])).toContain('page_content');
  });

  it('offers nothing where the request fails, so the step is left out', async () => {
    const { ask } = theirAi([
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);

    expect(await hearStory(STORY, ask)).toEqual([]);
  });

  it('sends other people in it by who they are, never by name, and offers facts that say so', async () => {
    const { provider, ask } = theirAi([{ value: { facts: ['rewrote the rota with my manager'] } }]);
    const story = `${STORY} My manager, Priya Shah, checked it, and Tunde said it would hold.`;

    expect(await hearStory(story, ask)).toEqual(['rewrote the rota with my manager']);
    const sent = JSON.stringify(provider.requests[0]);
    expect(sent).toContain('My manager checked it, and someone said it would hold.');
    expect(sent).not.toMatch(/Priya|Shah|Tunde/);
  });

  it('sends what the profile in use names as it is, as no one', async () => {
    const { provider, ask } = theirAi([{ value: { facts: [] } }]);
    await hearStory(
      'I spoke to Harbour Ferries about the night rota. At Tola Foods, my manager, Tola, showed me round.',
      ask,
      { known: ['Harbour Ferries', 'Tola Foods'] },
    );
    expect(JSON.stringify(provider.requests[0])).toContain(
      'I spoke to Harbour Ferries about the night rota. At Tola Foods, my manager showed me round.',
    );
  });

  it('sends someone whose name holds one the person said is no one by who they are', async () => {
    const { provider, ask } = theirAi([{ value: { facts: [] } }]);
    await hearStory('I wrote it in Ruby, and my manager, Ruby Okafor, reviewed it.', ask, {
      told: [{ name: 'Ruby', as: null }],
    });
    expect(JSON.stringify(provider.requests[0])).toContain(
      'I wrote it in Ruby, and my manager reviewed it.',
    );
  });

  it('sends its sums of money by how big they are, and offers what it hears of them so', async () => {
    const { provider, ask } = theirAi([{ value: { facts: ['saved a five-figure sum on fuel'] } }]);
    expect(await hearStory('We saved £30k on fuel that winter.', ask)).toEqual([
      'saved a five-figure sum on fuel',
    ]);
    const sent = JSON.stringify(provider.requests[0]);
    expect(sent).toContain('[a sum in the tens of thousands of pounds]');
    expect(sent).toContain(JSON.stringify(SUMS_WORDS).slice(1, -1));
    expect(sent).not.toContain('£30k');
  });

  it('sends someone as the person said who they are, where they did', async () => {
    const { provider, ask } = theirAi([{ value: { facts: [] } }]);
    await hearStory(`${STORY} I covered for Tunde.`, ask, {
      told: [{ name: 'Tunde', as: 'a colleague' }],
    });
    expect(JSON.stringify(provider.requests[0])).toContain('I covered for a colleague.');
  });
});

describe('what of it the check offers', () => {
  it('a sum by its size, but never a count that only matches the size', () => {
    expect(
      factsHeld(
        ['trained 6 deckhands', 'saved a six-figure sum on fuel', 'trained 4 deckhands'],
        'We saved £240k on fuel and trained 4 deckhands.',
      ),
    ).toEqual(['saved a six-figure sum on fuel', 'trained 4 deckhands']);
  });

  it('never a sum made general, copied as it was sent', () => {
    expect(
      factsHeld(
        ['saved [a sum in the hundreds of thousands of pounds] on fuel', 'trained 4 deckhands'],
        'We saved £240k on fuel and trained 4 deckhands.',
      ),
    ).toEqual(['trained 4 deckhands']);
  });

  it('never a figure the story doesn’t give', () => {
    expect(
      factsHeld(['6 of the crew off sick', 'kept 40 crossings a day', 'kept 30 crossings'], STORY),
    ).toEqual(['kept 30 crossings']);
  });

  it('never a figure bigger, or of another kind, than the story gives', () => {
    const saved = 'I saved £30 on stationery, and 12 per cent of 2,000 forms came back.';

    expect(
      factsHeld(
        ['saved £30k', 'saved 30 thousand', 'saved 30%', 'saved £30', '12% came back', '2k forms'],
        saved,
      ),
    ).toEqual(['saved £30', '12% came back', '2k forms']);
  });

  it('never a claim stronger than the story makes', () => {
    const helped = 'I helped the harbour master with the rota for the busy weeks.';

    expect(
      factsHeld(
        [
          'led the rota',
          'managed the harbour master',
          'helped with the rota',
          'ran it alone',
          'oversaw the rota',
          'supervised the crew',
          'spearheaded the change',
          'in charge of the rota',
          'solely responsible',
          'ownership of the rota',
          'championed the new rota',
        ],
        helped,
      ),
    ).toEqual(['helped with the rota']);
    // Where the story says it, the fact may too.
    expect(factsHeld(['led the handover'], 'I led the handover in launch week.')).toEqual([
      'led the handover',
    ]);
  });

  it('keeps each a few words, said once, and six at most', () => {
    expect(
      factsHeld(
        [
          '  rewrote   the rota ',
          'Rewrote the rota',
          '',
          'a fact so long that it reads as a sentence rather than as a chip to check',
          'with the harbour master',
          'summer timetable',
          'crew off sick',
          'crossings kept',
          'the busy season',
          'past the sixth',
        ],
        STORY,
      ),
    ).toEqual([
      'rewrote the rota',
      'with the harbour master',
      'summer timetable',
      'crew off sick',
      'crossings kept',
      'the busy season',
    ]);
  });
});

describe('the numbers in some words', () => {
  it('reads each as its language writes it, grouped by commas or dots and split by either', () => {
    expect([...numbersIn('200.000 descargas, 2.500,50 € y un 12,5 % más')]).toEqual([
      '200000',
      '2500.5',
      '12.5%',
    ]);
    expect([...numbersIn('200,000 downloads, €2,500.50 and 12.5% more')]).toEqual([
      '200000',
      '2500.5',
      '12.5%',
    ]);
    expect([...numbersIn('3.5 hours, 1,5 Stunden, 30 thousand and 4 per cent')]).toEqual([
      '3.5',
      '1.5',
      '30000',
      '4%',
    ]);
    expect([...numbersIn("200 000 visites, 2 500,50 € et 12'000 Franken")]).toEqual([
      '200000',
      '2500.5',
      '12000',
    ]);
    // Not where a word or a hyphen runs on from it, nor from the groups before it.
    expect([...numbersIn('3 100-person teams and a 2 400-metre race')]).toEqual([
      '3',
      '100',
      '2',
      '400',
    ]);
    expect([...numbersIn('a 1 000 000-strong crowd, 12 000,5-fold')]).toEqual([
      '1',
      '0',
      '12',
      '0.5',
    ]);
  });

  it('reads a number in words only as a whole word, whatever letters run on from it', () => {
    expect([...numbersIn('one team of ten, and a hundred thousand more')]).toEqual([
      '1',
      '10',
      '100000',
    ]);
    // "tenía" isn't "ten": an accented letter is a letter too.
    expect([...numbersIn('Cada equipo tenía su idea. Tenía razón.')]).toEqual([]);
    expect([...numbersIn('fifteen minutes, sixty boats and a dozen skippers')]).toEqual([
      '15',
      '60',
      '12',
    ]);
  });
});
