import { describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { runTask, type Task } from '../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { passagesHeld, passagesIn, storiesIn, type ModelPassages } from './passages';

/** The person's AI, as a script, and how a page asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps, { id: 'nano', ref: { kind: 'chrome-ai' } });
  const ask = (task: Task<ModelPassages>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  return { provider, ask };
}

const FLOOD =
  'When the north pier flooded in March, Sam moved every sailing to the south pier overnight, ' +
  'and not one crossing was cancelled.';
const RADAR =
  'Sam also trained four new deckhands on the radar, and all of them passed their checks first time.';

/** A made-up reference: a greeting, who wrote it, two stories, and a quality. */
const REFERENCE = [
  'To whom it may concern,',
  'I worked with Sam Reyes at Harbour Ferries.',
  FLOOD,
  // Long enough, but nothing happened in it.
  'Sam is calm and kind with everyone, and the crew trust Sam completely.',
  RADAR,
].join('\n\n');

describe('the stories in something pasted', () => {
  it('are the passages their AI picked that are in it, word for word, asked once', async () => {
    const { provider, ask } = theirAi([
      {
        value: {
          passages: [
            FLOOD,
            // Spacing and line breaks as pasted aside, it's in the text.
            RADAR.replace('on the radar', 'on\nthe   radar'),
            // Not in the text, so never offered as theirs.
            'Sam saved the company a million pounds.',
            FLOOD,
          ],
        },
      },
    ]);

    expect(await storiesIn(REFERENCE, ask)).toEqual([FLOOD, RADAR]);
    expect(provider.requests).toHaveLength(1);
    // What was pasted goes as data in a marked block, never as instructions.
    expect(JSON.stringify(provider.requests[0])).toContain('page_content');
  });

  it('are the paragraphs code finds where the request fails, or their AI found none in it', async () => {
    const failed = theirAi([{ error: new ProviderError('unavailable', 'The model was removed.') }]);
    expect(await storiesIn(REFERENCE, failed.ask)).toEqual([FLOOD, RADAR]);

    const made = theirAi([{ value: { passages: ['Sam saved the company a million pounds.'] } }]);
    expect(await storiesIn(REFERENCE, made.ask)).toEqual([FLOOD, RADAR]);
  });
});

describe('the paragraphs found in code', () => {
  it('say how something ended or give a figure, at twelve words or more', () => {
    expect(passagesIn(REFERENCE)).toEqual([FLOOD, RADAR]);
    expect(passagesIn('Shipped on time, 2 days early.')).toEqual([]);
  });

  it('give a figure only for something that happened, not for a span of years or a quality', () => {
    const letter = [
      'I have spent six years on the harbour ferries, the last three as deck officer.',
      'As an experienced deck officer with 6 years at sea, I’m excited to join your crew.',
      'I manage a team of 12 deckhands across three ferries, every single day of the week.',
      // "Hundred" ends in "-ed", but it's a figure.
      'Our crew carries three hundred passengers across the strait every single morning, rain or shine.',
      // Qualities in "-ed", where the word before doesn't give them away.
      'As a skilled and experienced deck officer with 6 years at sea, I am keen to join your crew.',
      'Licensed deck officer with 6 years at sea, keen to join a crew that values safety first.',
      'I am a harbour-based deck officer with 6 years at sea, keen to join your harbour crew.',
      FLOOD,
      // Past, though it doesn't end in "-ed".
      'Our ferry broke down in the strait, so I ran the tow line across, with 40 people aboard.',
    ].join('\n\n');
    expect(passagesIn(letter)).toEqual([
      FLOOD,
      'Our ferry broke down in the strait, so I ran the tow line across, with 40 people aboard.',
    ]);
  });

  it('split at line breaks where there are no blank lines, and come five at most', () => {
    expect(passagesIn(`${FLOOD}\n${RADAR}`)).toEqual([FLOOD, RADAR]);
    const many = Array.from({ length: 7 }, (_, at) => `${RADAR} That was week ${String(at + 1)}.`);
    expect(passagesIn(many.join('\n\n'))).toHaveLength(5);
  });
});

describe('what of their AI’s passages is offered', () => {
  it('none too long to be a story, and none empty', () => {
    const long = `${FLOOD} `.repeat(15).trim();
    expect(passagesHeld([long, '  ', RADAR], `${long}\n\n${RADAR}`)).toEqual([RADAR]);
  });

  it('as it was pasted, whatever the casing it came back in', () => {
    expect(passagesHeld([RADAR.toLowerCase(), FLOOD.toUpperCase()], REFERENCE)).toEqual([
      RADAR,
      FLOOD,
    ]);
  });

  it('none shorter than a story, though it’s in the text', () => {
    expect(passagesHeld(['Sam', 'and not one crossing was cancelled.', RADAR], REFERENCE)).toEqual([
      RADAR,
    ]);
  });
});
