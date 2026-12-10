import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { themeOf } from '../questions/themes';
import { checkedAnswer } from './checked';
import { fromResume, isFromResume } from './from-resume';
import { asksFit, type Answering } from './write';

/* A draft from the resume for now (DESIGN 6, "Other ways to answer"), from a made-up deck officer's resume. */

const ROTA = 'Rebuilt the crew rota for 14 night crossings, cutting overtime by a third.';
const DRILLS = 'Ran the monthly safety drills for a crew of 12.';
const LOG = 'Kept the engine log for the winter refit.';
const BUOYS = 'Charted the harbour buoys for the new pilot guide.';

const RESUME = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Deck officer',
  experience: [
    {
      id: 'j1',
      company: 'Coastal Crossings',
      title: 'Deckhand',
      start: '2016',
      end: '2019-08',
      highlights: [LOG, 'Ran the night crossings rota for the summer season.'],
    },
    {
      id: 'j2',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2019-09',
      current: true,
      highlights: [ROTA, DRILLS],
    },
  ],
  projects: [{ id: 'r1', name: 'Pilot guide', highlights: [BUOYS] }],
});

const ROTA_QUESTION = 'Tell us about a time you changed how a rota worked.';

describe('a draft from the resume for now', () => {
  it('is written from the line that shares most of the question’s words, the newest first', () => {
    const entry = fromResume(ROTA_QUESTION, 'a-time-when', RESUME);
    // Both jobs have a rota; the one held now is first.
    expect(entry).toMatchObject({
      shelf: 'stories',
      words: ROTA,
      label: 'Deck officer at Harbour Ferries',
      where: { kind: 'job', name: 'Harbour Ferries' },
      when: { start: '2019-09', end: null },
      profileId: 'p1',
    });
    expect(fromResume('How do you run a safety drill?', 'how-you-work', RESUME)).toMatchObject({
      shelf: 'how-i-work',
      words: DRILLS,
    });
    expect(fromResume('Tell us about charting a harbour.', 'a-time-when', RESUME)).toMatchObject({
      words: BUOYS,
      label: 'Pilot guide',
      where: { kind: 'project', name: 'Pilot guide' },
    });
  });

  it('is none where no line shares a word that says what’s asked, or there’s no resume', () => {
    expect(
      fromResume('Tell us about a time you disagreed with a teammate.', 'a-time-when', RESUME),
    ).toBeUndefined();
    expect(fromResume(ROTA_QUESTION, 'a-time-when', undefined)).toBeUndefined();
  });

  it('is none for why, an opinion or about them, which a resume doesn’t hold', () => {
    for (const kind of ['why', 'opinion', 'about-you'] as const) {
      expect(fromResume('Why do you want to run our night crossings rota?', kind, RESUME)).toBe(
        undefined,
      );
    }
  });

  it('always asks their AI whether the line answers the question, as code can’t tell', () => {
    const question = 'Tell us about a time you disagreed with your crew over the rota.';
    expect(themeOf(question)?.id).toBe('disagreement');
    const entry = fromResume(question, 'a-time-when', RESUME);
    if (entry === undefined) throw new Error('no line');
    expect(isFromResume(entry)).toBe(true);
    // A story kept on the question's theme isn't asked whether it answers it; a resume line is.
    expect(asksFit({ question, entry: { ...entry, id: 'story-1' } })).toBe(false);
    expect(asksFit({ question, entry })).toBe(true);
  });

  it('holds the draft to the figures on the line', () => {
    const entry = fromResume(ROTA_QUESTION, 'a-time-when', RESUME);
    if (entry === undefined) throw new Error('no line');
    const answering: Answering = { question: ROTA_QUESTION, entry };
    expect(
      checkedAnswer(
        { parts: ['I rebuilt the crew rota for 14 night crossings and cut overtime by a third.'] },
        answering,
      ),
    ).toMatchObject({ ok: true });
    expect(
      checkedAnswer(
        { parts: ['I rebuilt the crew rota for 20 night crossings and cut overtime by a third.'] },
        answering,
      ),
    ).toEqual({ ok: false, why: 'a figure they never gave' });
  });
});
