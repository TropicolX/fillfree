import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { FROM_TAPS_WORDS, fromTaps, isFromTaps } from './from-taps';
import { fromResume, isFromResume } from './from-resume';
import { asksFit, writeTask, type Answering } from './write';
import { scriptedProvider } from '../ai/scripted-provider';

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
});
