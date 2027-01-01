import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import {
  FROM_TAPS_WORDS,
  fromSteps,
  fromTaps,
  isFromTaps,
  onlyNamed,
  setsApart,
} from './from-taps';
import { fromResume, isFromResume } from './from-resume';
import { asksFit, writeTask, type Answering } from './write';
import { scriptedProvider } from '../ai/scripted-provider';
import { writeAnswer } from './checked';
import type { Ask } from './rewrite';

/* An answer from what they tapped (DESIGN 6, "Taps on a question's own card"), for a made-up pilot. */

const CHARTED = 'Drew the winter channel in Tidewater for 14 night crossings.';
const LOGGED = 'Kept the engine log for the refit.';
const PLOTTED = 'Moved the fleet from paper to a chart plotter.';

const RESUME = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour pilot',
  experience: [
    {
      id: 'j1',
      company: 'Coastal Crossings',
      title: 'Deckhand',
      start: '2016',
      end: '2019-08',
      highlights: [LOGGED, PLOTTED],
    },
    {
      id: 'j2',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2019-09',
      current: true,
      highlights: [CHARTED],
    },
  ],
  projects: [{ id: 'r1', name: 'Pilot guide', highlights: ['Checked it against Tidewaters.'] }],
});

const QUESTION = 'Which charting packages have you worked with?';

/** What the one request says, for an answer from an entry. */
async function requested(answering: Answering) {
  const provider = scriptedProvider([{ value: { fits: true, parts: ['I know Tidewater.'] } }]);
  await writeTask(answering).run(provider);
  return provider.requests[0]?.messages.map(({ content }) => content).join('\n') ?? '';
}

describe('an answer from what they tapped', () => {
  it('takes what they tapped and typed, and the resume’s lines that name it, newest first', () => {
    const entry = fromTaps(
      ['Tidewater', 'Chart plotter', 'Kelpscript'],
      '  Tidewater for the winter channel ',
      RESUME,
    );

    expect(entry).toMatchObject({
      shelf: 'how-i-work',
      label: 'Tidewater, Chart plotter, Kelpscript',
      taps: ['Tidewater', 'Chart plotter', 'Kelpscript'],
      profileId: 'p1',
      private: false,
    });
    // Not the line that names neither, nor the one with a longer word.
    expect(entry.words.split('\n')).toEqual([
      'Tidewater for the winter channel',
      `Deck officer at Harbour Ferries, now: ${CHARTED}`,
      `Deckhand at Coastal Crossings, until 2019-08: ${PLOTTED}`,
    ]);
  });

  it('is what they tapped alone where nothing was typed and no line names it', () => {
    expect(fromTaps(['Kelpscript'], '', RESUME).words).toBe('');
    expect(fromTaps(['Tidewater'], '', undefined).words).toBe('');
  });

  it('takes no line for a tap that only its job’s title, its company or its project names', () => {
    for (const tap of ['Deckhand', 'Coastal Crossings', 'Pilot guide']) {
      expect(fromTaps([tap], '', RESUME).words).toBe('');
    }
  });

  it('takes three lines of the resume at most', () => {
    const [job] = RESUME.experience;
    const many = Profile.parse({
      ...RESUME,
      experience: [
        { ...job, highlights: ['One', 'Two', 'Three', 'Four'].map((n) => `${n} in Tidewater.`) },
      ],
    });
    expect(fromTaps(['Tidewater'], '', many).words.split('\n')).toHaveLength(3);
  });

  it('isn’t taken for a line of the resume, and answers the question as it’s given', () => {
    const tapped = fromTaps(['Tidewater'], '', RESUME);
    expect([isFromTaps(tapped), isFromResume(tapped)]).toEqual([true, false]);
    expect(asksFit({ question: QUESTION, entry: tapped })).toBe(false);

    const line = fromResume('How do you draw a winter channel?', 'how-you-work', RESUME);
    expect(line === undefined ? undefined : isFromTaps(line)).toBe(false);
  });

  it('is asked for by naming what they tapped, and saying no more of it than their words do', async () => {
    const entry = fromTaps(['Tidewater', 'Kelpscript'], '', RESUME);
    const said = await requested({ question: QUESTION, entry });
    expect(said).toContain(FROM_TAPS_WORDS);
    expect(said).toContain('Tidewater\nKelpscript');
    expect(said).toContain(CHARTED);

    const note = { ...entry, id: 'how-1' };
    expect(await requested({ question: QUESTION, entry: note })).not.toContain(FROM_TAPS_WORDS);
  });

  it('says which taps nothing is said of, to be named once and no more', async () => {
    const some = fromTaps(['Tidewater', 'Kelpscript', 'Seamark'], '', RESUME);
    expect(onlyNamed(some)).toEqual(['Kelpscript', 'Seamark']);
    expect(await requested({ question: QUESTION, entry: some })).toContain(
      'They say nothing more of Kelpscript or Seamark: that belongs in the first sentence',
    );

    const none = fromTaps(['Kelpscript', 'Seamark'], '', RESUME);
    expect(onlyNamed(none)).toEqual(['Kelpscript', 'Seamark']);
    expect(await requested({ question: QUESTION, entry: none })).toContain(
      'that first sentence is the whole answer',
    );

    // Typed under them all, naming none: it's said of every one.
    const all = fromTaps(['Tidewater', 'Kelpscript'], 'planning the night crossings', RESUME);
    expect(onlyNamed(all)).toEqual([]);
    expect(await requested({ question: QUESTION, entry: all })).not.toContain(
      'They say nothing more',
    );
  });
});

describe('what an answer from their taps adds of its own', () => {
  const NAMED = 'I’ve worked with Tidewater and Kelpscript.';

  /** The answer their AI wrote from the two, once checked, and what it was asked to rewrite. */
  async function told(second: string, rewrite: string, words = '', first = NAMED) {
    const provider = scriptedProvider([
      { value: { parts: [`${first} ${second}`] } },
      { value: { sentences: [rewrite] } },
    ]);
    const ask: Ask = async (task) => (await task.run(provider)).value;
    const entry = fromTaps(['Tidewater', 'Kelpscript'], words, RESUME);
    const answer = await writeAnswer({ question: QUESTION, entry }, ask);
    return {
      answer: answer?.ok === true ? answer.words : answer?.why,
      rewrote: provider.requests[1]?.messages.map(({ content }) => content).join('\n'),
    };
  }

  it('sets none apart from the others: a sentence that does is written again', async () => {
    const plain = 'I drew the winter channel in Tidewater.';
    const { answer, rewrote } = await told(
      'The one I’ve actually used is Tidewater, for the winter channel.',
      plain,
    );

    expect(rewrote).toContain('sets one of the things they named above the others');
    expect(answer).toBe(`${NAMED} ${plain}`);
  });

  it.each([
    'I’ve worked with Tidewater and Kelpscript, though the one I actually use is Tidewater.',
    'I’ve worked with Kelpscript and Tidewater, and I use Tidewater most.',
    'I’ve worked with Kelpscript and Tidewater, mostly Tidewater.',
    'I’ve worked with Kelpscript and Tidewater, which I use most.',
  ])('names them all in its first sentence and sets one apart there: %s', async (first) => {
    const drawn = 'I drew the winter channel in Tidewater.';
    const { answer, rewrote } = await told(drawn, NAMED, '', first);

    expect(rewrote).toContain('sets one of the things they named above the others');
    expect(answer).toBe(`${NAMED} ${drawn}`);
  });

  it('takes a list of them as one, whatever its commas', () => {
    const taps = ['Tidewater', 'Kelpscript', 'Seamark'];
    for (const words of [
      'The ones I know best are Tidewater, Kelpscript, and Seamark.',
      'Tidewater, Kelpscript and Seamark are what I use most, for the winter channel.',
    ])
      expect(setsApart(words, taps, ''), words).toBe(false);
    expect(setsApart('I use Tidewater most, then Kelpscript and Seamark.', taps, '')).toBe(true);
    // The only one tapped has none to be set above.
    expect(setsApart('I use Tidewater, which I know best.', ['Tidewater'], '')).toBe(false);
  });

  it('keeps the sentence where its rewrite sets one apart still', async () => {
    const apart = 'I work mostly in Tidewater, for the winter channel.';
    const { answer } = await told(apart, 'Tidewater is what I use most, for the winter channel.');
    expect(answer).toBe(`${NAMED} ${apart}`);
  });

  it('never says there’s something they haven’t said', async () => {
    const plain = 'I know Kelpscript.';
    const { answer, rewrote } = await told(
      'I also know Kelpscript, though I haven’t said much about how I used it.',
      plain,
    );

    expect(rewrote).toContain('there’s something they haven’t said');
    expect(answer).toBe(`${NAMED} ${plain}`);
  });

  it.each([
    'I don’t wait to tell the crew when the tide turns in Tidewater.',
    'I never sail a route I don’t have notes to add to in Kelpscript.',
    'Nothing goes out until the harbour master is told.',
    'Most of my crossings were at night.',
    'I actually started on paper charts, which I still like best.',
    'I planned the best route for the winter channel in Tidewater.',
    'I drew most of the winter channel in Tidewater.',
  ])('leaves a sentence of their work that only sounds like it: %s', async (work) => {
    expect(await told(work, '')).toEqual({ answer: `${NAMED} ${work}`, rewrote: undefined });
  });

  it('is left as it is where they said so themselves, or where it’s said of them all', async () => {
    const own = await told('I use Tidewater most.', '', 'Tidewater is the one I use most');
    expect(own).toEqual({ answer: `${NAMED} I use Tidewater most.`, rewrote: undefined });

    const both = 'Tidewater and Kelpscript are the ones I know best.';
    expect(await told(both, '')).toEqual({ answer: `${NAMED} ${both}`, rewrote: undefined });
  });
});

describe('what they gave on a card of two steps, as the entry its draft is held by', () => {
  const steps = [
    {
      prompt: 'How did the week get planned?',
      tapped: [{ name: 'On the board first' }, { name: 'The skippers see it' }],
      typed: 'I do the tides myself',
    },
    {
      prompt: 'Which of these happened?',
      tapped: [{ name: 'Old list', scene: 'The list on the wall was a day old.' }],
    },
    { prompt: 'Who reads it?', tapped: [] },
  ];

  it('is each thing they tapped by its name, and what they typed, in order', () => {
    const entry = fromSteps(steps, RESUME);
    expect(entry).toMatchObject({ shelf: 'how-i-work', profileId: 'p1' });
    expect(entry.words.split('\n')).toEqual([
      'On the board first',
      'The skippers see it',
      'I do the tides myself',
      'Old list',
    ]);
    expect(isFromTaps(entry)).toBe(true);
    expect(fromSteps(steps, undefined).profileId).toBeNull();
  });

  it('is another entry once anything given is', () => {
    const { id } = fromSteps(steps, RESUME);
    expect(fromSteps(steps, RESUME).id).toBe(id);
    expect(fromSteps(steps.slice(0, 1), RESUME).id).not.toBe(id);
  });
});
