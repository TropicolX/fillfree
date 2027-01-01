import { describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import type { KeptFile } from '../files/kept-file';
import { Profile } from '../profiles/profile';
import { heardOn } from '../questions/heard';
import { answersOf, answersWithKept, profileInUse, queuedAnswers, withOwn } from './answers';

/* What the engine is given to fill a form with, read from where a made-up person's answers are kept. */

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  contact: { fullName: 'Linnea Haverkamp' },
});
const another = Profile.parse({
  id: 'p2',
  createdAt: 2,
  updatedAt: 2,
  name: 'Freight work',
  contact: { fullName: 'Linnea Haverkamp' },
});
const saved: Standing[] = [{ topic: 'moving', choice: 'yes' }];
const kept: KeptFile = {
  id: 'f1',
  createdAt: 1,
  updatedAt: 1,
  kind: 'resume',
  profileId: 'p1',
  name: 'linnea-haverkamp.pdf',
  type: 'application/pdf',
  size: 8,
  data: 'JVBERgD/gAo=',
};

/** The places answers are kept, with a profile read from a resume unless `read` says otherwise. */
const sources = ({ read = true } = {}) => ({
  settings: {
    get: ((key: string) =>
      Promise.resolve(
        key === 'profileInUse' ? (read ? 'p1' : null) : key === 'workIn' ? ['SE'] : null,
      )) as never,
  },
  profiles: {
    get: (id: string) => Promise.resolve(id === 'p1' ? profile : undefined),
    list: () => Promise.resolve([profile, another]),
  },
  bank: { standingAnswers: () => Promise.resolve(saved) },
});

describe('what the person has told fillfree', () => {
  it('is their profile, every profile they have, their saved answers, where they can work, and their resume’s file where it’s kept', async () => {
    const asked: string[] = [];
    const files = {
      resumeOf: (profileId: string) => {
        asked.push(profileId);
        return Promise.resolve(kept);
      },
    };

    expect(await answersOf({ ...sources(), files })).toEqual({
      profile,
      profiles: [profile, another],
      saved,
      workIn: ['SE'],
      resume: { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' },
    });
    expect(asked).toEqual(['p1']);
  });

  it('has no file where none was kept, none can be read, or nowhere keeps them', async () => {
    const none = { resumeOf: () => Promise.resolve(undefined) };
    const broken = { resumeOf: () => Promise.reject(new Error('The database is shut.')) };

    for (const files of [none, broken, undefined]) {
      const answers = await answersOf({ ...sources(), ...(files === undefined ? {} : { files }) });
      expect(answers).toEqual({ profile, profiles: [profile, another], saved, workIn: ['SE'] });
    }
  });

  it('asks for no file when no resume was read', async () => {
    let asked = 0;
    const files = {
      resumeOf: () => {
        asked += 1;
        return Promise.resolve(kept);
      },
    };

    expect(await answersOf({ ...sources({ read: false }), files })).toEqual({
      profile: undefined,
      profiles: [profile, another],
      saved,
      workIn: ['SE'],
    });
    expect(asked).toBe(0);
  });

  it('has no other profile where they can’t be read, and still its own', async () => {
    const shut = () => Promise.reject(new Error('The database is shut.'));
    const { settings, profiles, bank } = sources();

    expect(await answersOf({ settings, profiles: { ...profiles, list: shut }, bank })).toEqual({
      profile,
      profiles: [],
      saved,
      workIn: ['SE'],
    });
  });

  it('says the profile couldn’t be read, as it isn’t one still to add, and has the rest', async () => {
    const shut = () => Promise.reject(new Error('The database is shut.'));
    const { settings, profiles, bank } = sources();

    expect(await answersOf({ settings, profiles: { ...profiles, get: shut }, bank })).toEqual({
      profile: undefined,
      profileUnread: true,
      profiles: [profile, another],
      saved,
      workIn: ['SE'],
    });
    // Alone it's none, for what only reads a profile where there is one.
    expect(await profileInUse({ settings, profiles: { ...profiles, get: shut } })).toBeUndefined();
    expect(await profileInUse({ settings, profiles })).toEqual(profile);
  });

  it('has the answers they kept from forms too, for their AI’s runs, and none where those can’t be read', async () => {
    const kept = [{ question: 'Have you ever been convicted of a criminal offence?', words: 'No' }];
    const keeping = { ...sources().bank, keptAnswers: () => Promise.resolve(kept) };
    const broken = {
      ...sources().bank,
      keptAnswers: () => Promise.reject(new Error('The database is shut.')),
    };

    expect(await answersWithKept({ ...sources(), bank: keeping })).toEqual({
      profile,
      profiles: [profile, another],
      saved,
      workIn: ['SE'],
      kept,
    });
    expect(await answersWithKept({ ...sources(), bank: broken })).toMatchObject({ kept: [] });
  });
});

describe('a queued application’s answers', () => {
  const told = { profile, saved, workIn: ['SE'] };
  const LEVER = 'https://jobs.lever.co/harbour-ferries/abc/apply';

  it('say where its job was found and the company it’s for, by its job', () => {
    expect(
      queuedAnswers(told, {
        address: LEVER,
        job: { company: 'Coastal Crossings', source: 'lever' },
      }),
    ).toMatchObject({
      ...told,
      heard: heardOn('lever'),
      company: { name: 'Coastal Crossings', names: ['Coastal Crossings', 'harbour-ferries'] },
    });
  });

  it('know it by its board’s name alone with no job, its job’s alone off a board, else not', () => {
    expect(queuedAnswers(told, { address: LEVER })).toEqual({
      ...told,
      company: { names: ['harbour-ferries'] },
    });
    expect(
      queuedAnswers(told, {
        address: 'https://example.com/careers/deckhand',
        job: { company: 'Pier Cafe', source: 'somewhere-else' },
      }),
    ).toEqual({ ...told, company: { name: 'Pier Cafe', names: ['Pier Cafe'] } });
    expect(queuedAnswers(told, { address: 'https://example.com/careers/deckhand' })).toEqual(told);
  });

  it('fill what the person answered for it alone first, before an answer kept from another form', () => {
    const WHY = 'Why do you want to work here?';
    const fromAnother = { question: WHY, words: 'The night routes.', company: 'Pier Cafe' };
    const own = { question: WHY, words: 'The crews.' };

    expect(
      queuedAnswers({ ...told, kept: [fromAnother] }, { address: LEVER, own: [own] }).kept,
    ).toEqual([own, fromAnother]);
    expect(queuedAnswers({ ...told, kept: [fromAnother] }, { address: LEVER }).kept).toEqual([
      fromAnother,
    ]);
    expect(withOwn(told, [own]).kept).toEqual([own]);
    expect(withOwn(told, [])).toBe(told);
  });

  it('carry whose names count, where they could be read', () => {
    const theirs = { applying: ['Harbour Ferries'], worked: ['Pier Cafe'] };
    expect(queuedAnswers(told, { address: LEVER, theirs })).toMatchObject({ theirs });
  });
});
