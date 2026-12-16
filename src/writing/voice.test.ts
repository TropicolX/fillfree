import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { Profile } from '../profiles/profile';
import { RULES } from '../letters/request';
import { TONE_SYSTEM, WRITE_SYSTEM } from './write';
import {
  bulletsOf,
  CALIBRATED,
  ENDS,
  foundIn,
  toCalibrate,
  voiceFor,
  voiceLines,
  voiceOf,
  withChoice,
  writingOf,
  type VoiceChoice,
  UNTIL_KNOWN,
} from './voice';

/* How a made-up person writes, measured from their own writing (SPEC 4.14's voice profile). */

/** A deckhand who writes short and plain, in British spelling, crediting the crew. */
const DECKHAND = [
  'Deckhand on the night crossings, keeping the crew and the timetable on track.',
  'We’d got the rota wrong. I organised a swap with the night crew. It wasn’t a big job, but we sailed on time. Our colour codes for the shifts were a bit of a mess too. I’d fix them first next time. We kept the harbour running all winter.',
];

/** A planner who writes long and careful sentences, in American spelling, about their own part. */
const PLANNER = [
  'In my previous role, I organized the quarterly planning process for a team of twelve engineers across three offices.',
  'Furthermore, I am responsible for the color standards that every product team in the company now follows in each of its releases. I do not consider a project finished until the documentation is complete and reviewed by the people who rely on it.',
  'In order to reduce support requests, I analyzed six months of tickets and rewrote the onboarding guides for new starters. It is the part of the work that I enjoy the most, and I believe that it shows in my results.',
];

describe('a voice profile in plain words', () => {
  it('says how someone short and plain writes, with their own words as examples', () => {
    expect(voiceLines(voiceOf(DECKHAND))).toEqual([
      'Short sentences, about 8 words each.',
      'Uses contractions, like “we’d” and “wasn’t”.',
      'British spelling, like “organised” and “colour”.',
      'Everyday words, like “got” and “a bit”.',
      'Says “we” as often as “I”, or more.',
    ]);
  });

  it('says how someone long and formal writes', () => {
    expect(voiceLines(voiceOf(PLANNER))).toEqual([
      'Long sentences, about 21 words each.',
      'Writes words out in full, like “I am” and “do not”.',
      'American spelling, like “organized” and “color”.',
      'Formal words, like “furthermore” and “in order to”.',
      'Says “I”, rarely “we”.',
    ]);
  });

  it('says nothing from too little writing', () => {
    expect(voiceLines(voiceOf([]))).toEqual([]);
    expect(voiceLines(voiceOf(['I’d swap the shifts round. We sailed on time.']))).toEqual([]);
  });

  it('says nothing of a trait their writing doesn’t lean on clearly', () => {
    const mixed = voiceOf([
      'The colour of the night boat changed. The color of the day boat didn’t. I organised one refit, and we organized the other. It is not a big fleet, and I’m fond of it, but I am not sentimental, and we’d never sell her.',
    ]);
    expect(mixed.spelling).toBeUndefined();
    // Three contractions to two written out: only two to one is clear.
    expect(mixed.contractions).toBeUndefined();
    // One "we" among five is "I" mostly.
    expect(
      voiceOf(['I did it. We did it. I did it again. I did it once more. I am done.']).self,
    ).toBe('mostly-i');
  });

  it('counts no name as spelling, no possessive as a contraction, and no "it is" that ends a clause', () => {
    const voice = voiceOf([
      'Harbour Ferries took me on. The Colour Lab hired me after. Jo’s plan and the crew’s rota were mine to run. I know where it is. That is how it was.',
    ]);
    expect(voice.spelling).toBeUndefined();
    expect(voice.contractions).toBeUndefined();
    // A sentence's first word counts in lower case where the next word is, as a bullet's does.
    expect(
      voiceOf(['Organised the winter refit. Harbour Ferries took me on. I organised the swaps.'])
        .spelling,
    ).toEqual({ british: true, like: ['organised'] });
    // Two contractions to one "that is": "it is" ending a clause couldn't have been one.
    expect(
      voiceOf(['I didn’t ask where it is. I’m not sure what it is. That is the crew’s job.'])
        .contractions,
    ).toEqual({ uses: true, like: ['didn’t', 'I’m'] });
  });

  it('counts a spelling with a prefix before its stem, on either side', () => {
    expect(
      voiceOf([
        'I reorganised the winter rota. The unrecognised hours were paid. We relabelled it.',
      ]).spelling,
    ).toEqual({ british: true, like: ['reorganised', 'unrecognised'] });
    expect(
      voiceOf(['I reorganized the winter rota. The unrecognized hours were paid. We relabeled it.'])
        .spelling,
    ).toEqual({ british: false, like: ['reorganized', 'unrecognized'] });
  });

  it('takes the examples seen most, the first seen first where as many', () => {
    expect(voiceOf(['I’m sure. I didn’t. I didn’t again. We’d know.']).contractions).toEqual({
      uses: true,
      like: ['didn’t', 'I’m'],
    });
  });
});

describe('their choices over what their writing shows', () => {
  it('lights what every request asks for, where neither their writing nor a choice says', () => {
    // Settings lights these as what fillfree uses, so each kind of request has to ask for them.
    expect(UNTIL_KNOWN).toEqual({ contractions: 'use', tone: 'everyday' });
    for (const rules of [WRITE_SYSTEM, TONE_SYSTEM, RULES.join(' ')]) {
      expect(rules).toContain('with contractions and everyday words');
    }
  });

  it('keeps their words where a choice is what their writing shows, and drops them against it', () => {
    expect(
      voiceLines(voiceOf(DECKHAND), {
        sentences: 'short',
        contractions: 'in-full',
        spelling: 'american',
        tone: 'everyday',
        self: 'i',
      }),
    ).toEqual([
      'Short sentences, about 8 words each.',
      'Writes words out in full.',
      'American spelling.',
      'Everyday words, like “got” and “a bit”.',
      'Says “I”, rarely “we”.',
    ]);
  });

  it('says a sentence length chosen against their writing as its range, and the rest as measured', () => {
    expect(voiceLines(voiceOf(DECKHAND), { sentences: 'long' })).toEqual([
      'Long sentences, more than 20 words.',
      'Uses contractions, like “we’d” and “wasn’t”.',
      'British spelling, like “organised” and “colour”.',
      'Everyday words, like “got” and “a bit”.',
      'Says “we” as often as “I”, or more.',
    ]);
    expect(voiceLines(voiceOf(PLANNER), { sentences: 'medium' })[0]).toBe(
      'Medium sentences, 13 to 20 words.',
    );
  });

  it('says what they chose where their writing doesn’t show it yet, with no examples', () => {
    expect(
      voiceLines(voiceOf([]), {
        sentences: 'short',
        contractions: 'use',
        spelling: 'british',
        tone: 'formal',
        self: 'mostly-i',
      }),
    ).toEqual([
      'Short sentences, 12 words or fewer.',
      'Uses contractions.',
      'British spelling.',
      'Formal words.',
      'Says “I” mostly, and “we” for the team.',
    ]);
  });

  it('chooses one trait, or gives it back, and leaves the rest as they were', () => {
    const chosen: VoiceChoice = { spelling: 'british', self: 'we' };
    expect(withChoice(chosen, 'spelling', 'american')).toEqual({
      spelling: 'american',
      self: 'we',
    });
    expect(withChoice(chosen, 'tone', 'formal')).toEqual({ ...chosen, tone: 'formal' });
    expect(withChoice(chosen, 'spelling', undefined)).toEqual({ self: 'we' });
    expect(chosen).toEqual({ spelling: 'british', self: 'we' });
  });

  it('puts what their writing shows in a choice’s terms, for Settings to light', () => {
    expect(foundIn(voiceOf(DECKHAND))).toEqual({
      sentences: 'short',
      contractions: 'use',
      spelling: 'british',
      tone: 'everyday',
      self: 'we',
    });
    expect(foundIn(voiceOf(PLANNER))).toEqual({
      sentences: 'long',
      contractions: 'in-full',
      spelling: 'american',
      tone: 'formal',
      self: 'i',
    });
    expect(foundIn(voiceOf([]))).toEqual({});
  });
});

describe('two versions’ trait', () => {
  it('asks first about what fillfree neither found nor was told, sentences first', () => {
    expect(toCalibrate({}, {})).toBe('sentences');
    expect(toCalibrate({ sentences: { words: 9 } }, {})).toBe('contractions');
    expect(toCalibrate({}, { sentences: 'long', contractions: 'use' })).toBe('tone');
    expect(
      toCalibrate(
        { sentences: { words: 9 }, contractions: { uses: true, like: [] } },
        { tone: 'formal' },
      ),
    ).toBe('self');
  });

  it('then confirms what it found at one of a trait’s ends, never a middle, and has none left after', () => {
    // The deckhand's writing shows all four at an end: short, contractions, everyday, "we".
    expect(toCalibrate(voiceOf(DECKHAND), {})).toBe('sentences');
    expect(toCalibrate(voiceOf(DECKHAND), { sentences: 'short' })).toBe('contractions');
    // Medium sentences and "I" mostly stay as found: neither end would confirm them.
    const middling = {
      ...voiceOf(DECKHAND),
      sentences: { words: 16 },
      self: 'mostly-i' as const,
    };
    expect(toCalibrate(middling, {})).toBe('contractions');
    expect(toCalibrate(middling, { contractions: 'use', tone: 'everyday' })).toBeUndefined();
    expect(
      toCalibrate({}, { sentences: 'medium', contractions: 'use', tone: 'formal', self: 'i' }),
    ).toBeUndefined();
  });

  it('says each end as one line on how they write, as each version is asked for', () => {
    expect(CALIBRATED.map((trait) => ENDS[trait].map((end) => voiceLines({}, end)))).toEqual([
      [['Short sentences, 12 words or fewer.'], ['Long sentences, more than 20 words.']],
      [['Uses contractions.'], ['Writes words out in full.']],
      [['Everyday words.'], ['Formal words.']],
      [['Says “I”, rarely “we”.'], ['Says “we” as often as “I”, or more.']],
    ]);
  });

  it('leaves the trait two versions differ in out of how they write, and the rest as they were', () => {
    const voice = voiceOf(DECKHAND);
    const all = voiceLines(voice, { tone: 'formal' });
    expect(voiceLines(voice, { tone: 'formal' }, 'contractions')).toEqual(
      all.filter((line) => !line.startsWith('Uses contractions')),
    );
    expect(voiceLines(voice, { tone: 'formal' }, 'tone')).toEqual(
      all.filter((line) => line !== 'Formal words.'),
    );
    expect(voiceLines(voice, { tone: 'formal' }, 'tone')).toHaveLength(all.length - 1);
  });
});

/** A resume whose bullets alone show how it's spelt: a job's, a project's and a school's. */
const BULLETED = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  contact: { fullName: 'Jo Ferris', email: 'jo.ferris@example.com' },
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deckhand',
      highlights: [
        'Organised the winter refit of two ferries, and wasn’t late once.',
        'Utilised the new colour codes on every shift rota.',
      ],
    },
  ],
  projects: [
    {
      id: 'pr1',
      name: 'Rota board',
      highlights: ['Furthermore, didn’t miss a sailing in two winters.'],
    },
  ],
  education: [
    {
      id: 'ed1',
      institution: 'Harbourline Academy',
      highlights: [
        'Trained four new deckhands in the harbour drills.',
        'Couldn’t have done it without the night crew.',
      ],
    },
  ],
});

describe('the resume’s spelling', () => {
  it('takes every bullet: each job’s, each project’s and each school’s', () => {
    expect(bulletsOf(BULLETED)).toEqual([
      'Organised the winter refit of two ferries, and wasn’t late once.',
      'Utilised the new colour codes on every shift rota.',
      'Furthermore, didn’t miss a sailing in two winters.',
      'Trained four new deckhands in the harbour drills.',
      'Couldn’t have done it without the night crew.',
    ]);
    expect(bulletsOf(undefined)).toEqual([]);
  });

  it('counts the bullets for spelling alone, as they aren’t sentences', () => {
    // Five sentences, three contractions and two formal words in them, and none of those count.
    expect(voiceOf(writingOf(BULLETED, []))).toEqual({});
    expect(voiceFor(BULLETED, [])).toEqual({
      spelling: { british: true, like: ['organised', 'utilised'] },
    });
  });
});

describe('their writing, for the voice profile', () => {
  const profile = Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Jo Ferris', email: 'jo.ferris@example.com' },
    summary: 'Deckhand on the night crossings.',
    experience: [
      {
        id: 'j1',
        company: 'Harbour Ferries',
        title: 'Deckhand',
        summary: 'Kept the night boat running.',
        highlights: ['Trained 3 new deckhands'],
      },
      { id: 'j2', company: 'Berth 7 Ferries', title: 'Porter' },
    ],
    projects: [{ id: 'pr1', name: 'Rota board', summary: 'A rota the whole crew could read.' }],
  });
  let at = 0;
  const kept = (shelf: string, words: string, more: Record<string, unknown> = {}) =>
    BankEntry.parse({
      id: `e${String(++at)}`,
      createdAt: at,
      updatedAt: at,
      shelf,
      profileId: null,
      words,
      ...(shelf === 'answers' ? { question: 'A question', category: 'general' } : {}),
      ...more,
    });

  it('takes the resume’s summaries and what they told fillfree under the profile in use', () => {
    const entries = [
      kept('stories', 'We’d got the rota wrong, so I swapped the shifts.'),
      kept('how-i-work', 'I write the plan down before the shift.', { profileId: 'p1' }),
      kept('answers', 'I’d like a crew of my own to run, on the night boats if I can.'),
    ];
    expect(writingOf(profile, entries)).toEqual([
      'Deckhand on the night crossings.',
      'Kept the night boat running.',
      'A rota the whole crew could read.',
      'We’d got the rota wrong, so I swapped the shifts.',
      'I write the plan down before the shift.',
      'I’d like a crew of my own to run, on the night boats if I can.',
    ]);
  });

  it('leaves out a private entry, another profile’s, a short answer and the resume’s bullets', () => {
    const entries = [
      kept('stories', 'The skipper and I fell out over the rota.', { private: true }),
      kept('how-i-work', 'I check the tide tables twice.', { profileId: 'p2' }),
      kept('answers', 'Portsmouth'),
    ];
    expect(writingOf(profile, entries)).toEqual([
      'Deckhand on the night crossings.',
      'Kept the night boat running.',
      'A rota the whole crew could read.',
    ]);
    expect(writingOf(undefined, entries)).toEqual([]);
  });

  it('takes what they filled in where they changed a draft, long enough to be writing, after the rest', () => {
    const changed = ['I took us across in thick fog, on the radar alone.', 'Radar only.'];
    expect(writingOf(profile, [], changed)).toEqual([
      'Deckhand on the night crossings.',
      'Kept the night boat running.',
      'A rota the whole crew could read.',
      'I took us across in thick fog, on the radar alone.',
    ]);
    expect(writingOf(undefined, [], changed)).toEqual([
      'I took us across in thick fog, on the radar alone.',
    ]);
  });

  it('hears how they write in what they filled in, where they changed drafts', () => {
    const changed = [
      'I took us across in fog. Radar only, all night. We made port by six.',
      'The skipper was ill. I took the night crossing. Nobody else could.',
    ];
    expect(voiceFor(undefined, []).sentences).toBeUndefined();
    // Six sentences of 6, 4, 5, 4, 5 and 3 words: the middle is 4.5.
    expect(voiceFor(undefined, [], changed).sentences).toEqual({ words: 5 });
  });
});
