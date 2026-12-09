import { describe, expect, it } from 'vitest';
import type { BankEntry } from '../../bank/entry';
import { kindFromWording } from '../../questions/kinds';
import { captureFor } from './capture';
import type { Card } from './cards';

describe('the question that gets an application’s capture card', () => {
  const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
  const LEARNED = 'Describe a time you had to learn something fast.';
  const WHY = 'Why do you want to work with us?';
  const asked = (id: string, question: string, lines: 'one' | 'several' = 'several'): Card => ({
    id,
    question,
    about: '',
    hint: '',
    why: '',
    ask: { with: 'words', lines, type: 'text' },
  });
  const told: BankEntry = {
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    label: '',
    words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
    facts: [],
    taps: [],
    when: null,
    where: { kind: 'volunteering', name: 'Volunteering' },
    questionKinds: ['a-time-when', 'disagreement'],
    people: [],
    exactFigures: false,
    private: false,
    source: 'typed',
    uses: [],
  };
  const anyone = { profileId: null };

  it('is the first “time when” the bank has nothing for, one a form', () => {
    expect(captureFor([asked('e1', DISAGREED), asked('e2', LEARNED)], [], anyone, [])).toEqual({
      id: 'e1',
      question: DISAGREED,
      kind: 'a-time-when',
    });
  });

  it('isn’t one that a question with no card of its own comes before', () => {
    // A knowledge test is a skill check with no card, an assessment of theirs (SPEC 2.4): it never
    // takes the one capture.
    const DESIGN = 'How would you design a rate limiter for a public API?';
    expect(kindFromWording(DESIGN)).toBe('skill-check');
    expect(captureFor([asked('e1', DESIGN), asked('e2', LEARNED)], [], anyone, [])?.id).toBe('e2');
  });

  it('is why at the question unless the bank has a why for this very job', () => {
    // What they want next, from onboarding, isn't what drew them to this job.
    const wantsNext: BankEntry = { ...told, id: 'w1', shelf: 'why', jobId: null };
    const forThisJob: BankEntry = { ...told, id: 'w2', shelf: 'why', jobId: 'job-7' };

    expect(kindFromWording(WHY)).toBe('why');
    expect(captureFor([asked('e1', WHY)], [wantsNext], anyone, [])).toEqual({
      id: 'e1',
      question: WHY,
      kind: 'why',
    });
    expect(
      captureFor([asked('e1', WHY)], [forThisJob], { profileId: null, jobId: 'job-7' }, []),
    ).toBeUndefined();
    expect(
      captureFor([asked('e1', WHY)], [forThisJob], { profileId: null, jobId: 'job-8' }, [])?.kind,
    ).toBe('why');
  });

  it('is a how-you-work question where it comes first, for the tap card', () => {
    const HOW = 'How do you prioritise when everything is urgent?';
    expect(kindFromWording(HOW)).toBe('how-you-work');

    expect(captureFor([asked('e1', HOW), asked('e2', DISAGREED)], [], anyone, [])).toEqual({
      id: 'e1',
      question: HOW,
      kind: 'how-you-work',
    });
  });

  it('is a question asking their level with a skill, for the skill check, never a knowledge test', () => {
    const LEVEL = 'What is your level of experience with radar?';
    const DESIGN = 'How would you design a rate limiter for a public API?';

    expect(kindFromWording(DESIGN)).toBe('skill-check');
    expect(captureFor([asked('e1', DESIGN), asked('e2', LEVEL)], [], anyone, [])).toEqual({
      id: 'e2',
      question: LEVEL,
      kind: 'skill-check',
    });
    expect(captureFor([asked('e1', DESIGN)], [], anyone, [])).toBeUndefined();
  });

  it('is a question on a theme no story is kept on, however many stories the bank has', () => {
    const learned: BankEntry = { ...told, id: 's2', questionKinds: ['a-time-when', 'learning'] };
    const onNone: BankEntry = { ...told, id: 's3', questionKinds: ['a-time-when'] };
    // The story kept on learning answers the first; nothing kept answers the second.
    expect(
      captureFor([asked('e1', LEARNED), asked('e2', DISAGREED)], [learned, onNone], anyone, []),
    ).toEqual({ id: 'e2', question: DISAGREED, kind: 'a-time-when' });
    expect(captureFor([asked('e1', LEARNED)], [learned, onNone], anyone, [])).toBeUndefined();
  });

  it('is a question whose stories the application’s other questions have', () => {
    const taken = (question: string) => (question === DISAGREED ? ['s1'] : []);
    expect(captureFor([asked('e1', DISAGREED)], [told], anyone, [], undefined, taken)).toEqual({
      id: 'e1',
      question: DISAGREED,
      kind: 'a-time-when',
    });
  });

  it('is none where the bank has a story ready, the kind is turned off, or the box is one line', () => {
    expect(captureFor([asked('e1', DISAGREED)], [told], anyone, [])).toBeUndefined();
    expect(captureFor([asked('e1', DISAGREED)], [], anyone, ['a-time-when'])).toBeUndefined();
    expect(captureFor([asked('e1', DISAGREED, 'one')], [], anyone, [])).toBeUndefined();
  });
});
