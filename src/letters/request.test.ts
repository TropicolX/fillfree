import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { Profile } from '../profiles/profile';
import { FLOOD, OF, PLANNER, QUIZ, story } from './letter.fixture';
import { againRequest, letterRequest, type LetterOf, resumeOf, resumeWords } from './request';

/** What a letter's request sends: its instructions, and the rest. */
async function sent(of: LetterOf) {
  const request = letterRequest(of);
  if (request === undefined) throw new Error('No request.');
  const provider = scriptedProvider([{ value: { paragraphs: [] } }]);
  await request.task.run(provider);
  const messages = provider.requests[0]?.messages ?? [];
  return {
    request,
    asked: messages.find(({ role }) => role === 'user')?.content ?? '',
    system: messages.find(({ role }) => role === 'system')?.content ?? '',
  };
}

describe('the request that writes a cover letter (SPEC 4.6)', () => {
  it('sends the job, its posting, and the resume by job and project after tags', async () => {
    const { asked, system, request } = await sent(OF);

    expect(asked).toContain(
      '<page_content source="the job">\nTransport Planner, Practice Studio, Leeds\n',
    );
    expect(asked).toContain('Practice Studio delivers groceries to 200,000 homes');
    expect(asked).toContain(
      '<page_content source="the person’s resume">\nRoute planner\n' +
        'Route planner who keeps a fleet on time.\n' +
        '[J1] Route Planner, Northwind Freight, Leeds, April 2021 to now\n' +
        'Plan delivery routes for 40 drivers across three depots\n' +
        'Helped cut fuel costs by 12% with night runs\n' +
        '[J2] Dispatcher, Harbour Ferries, Hull, March 2018 to March 2021\n' +
        'Led the night desk’s handovers\n' +
        '[P1] Rota Board\nShared the rota with 3 depots\n' +
        'BTEC, Business, Hull College\nSkills: Excel, Route planning\n',
    );
    expect([...request.sent.tags.keys()]).toEqual(['J1', 'J2', 'P1', 'T1', 'T2']);
    // Never their contact details, and nothing of the job's in fillfree's own instructions.
    expect(asked).not.toContain('ines.marlow');
    expect(system).not.toContain('Practice Studio');
    expect(system).not.toContain('Transport Planner');
  });

  it('sends the two stories that fit best, by their confirmed facts alone', async () => {
    const ferry = story([['kept late ferries’ loads moving', true]], {
      where: { kind: 'job', name: 'Harbour Ferries' },
    });
    const never = [
      story([['rebuilt the night rota', true]], { private: true }),
      story([['ran the depot alone for a week', false]]),
      story([['moved 9 routes onto the river', true]], {
        where: { kind: 'job', name: 'Tidewell' },
      }),
      story([['wrote a rota guide', true]], { profileId: 'p2' }),
    ];
    const { asked, request } = await sent({ ...OF, entries: [FLOOD, ferry, QUIZ, ...never] });

    // The flood shares the posting's words; of the two that share none, the newer.
    expect(asked).toContain(
      '<page_content source="the person’s stories">\n' +
        '[T1] At Northwind Freight (J1): moved every route from a flooded depot to the other ' +
        'two in one night\n[T2] At Harbour Ferries (J2): kept late ferries’ loads moving\n',
    );
    expect(request.sent.tags.get('T1')).toMatchObject({
      part: 'story',
      entry: FLOOD,
      under: { part: 'job', id: 'x1' },
    });
    for (const words of ['200 hours', 'office quiz', 'night rota', 'alone', '9 routes', 'guide']) {
      expect(asked).not.toContain(words);
    }
    // A story's own words never go: only its facts.
    expect(asked).not.toContain('Ada');
  });

  it('sends neither of two facts that disagree until the person says which is right', async () => {
    const four = story([
      ['led 4 people the night the depot flooded', true],
      ['moved every route to the other two depots', true],
    ]);
    const six = story([['led 6 people the night the depot flooded', true]]);
    const { asked } = await sent({ ...OF, entries: [four, six] });

    expect(asked).toContain('(J1): moved every route to the other two depots\n');
    expect(asked).not.toContain('4 people');
    expect(asked).not.toContain('6 people');
  });

  it('says other people by who they are, and sums by how big unless kept as told', async () => {
    const people = [{ name: 'Tunde Bakare', as: 'a colleague' }];
    const covered = story([['covered for Tunde Bakare and saved £40,000 on fuel', true]], {
      people,
    });
    const exact = story([['saved £3,000 on tyres with Tunde', true]], {
      exactFigures: true,
      people,
    });
    const { asked } = await sent({
      ...OF,
      entries: [covered, exact],
      changes: [{ drafted: 'Tunde and I kept the vans going.', filled: 'Tunde and I kept going.' }],
    });

    expect(asked).not.toContain('Tunde');
    expect(asked).not.toContain('£40,000');
    expect(asked).toContain('covered for a colleague and saved [a sum in');
    expect(asked).toContain('saved £3,000 on tyres with a colleague');
    expect(asked).toContain('A sum in square brackets is how big a sum of money was');
  });

  it('sends how they write and their two last letters, and what to take from them', async () => {
    const { asked } = await sent({
      ...OF,
      voice: ['Short sentences.', 'Writes “I”, not “we”.'],
      changes: [
        { drafted: 'I am keen to join.', filled: 'I’d like to join.' },
        { drafted: 'I would welcome a call.', filled: 'I’d like to talk.' },
        { drafted: 'An older letter.', filled: 'An older letter, as left.' },
      ],
    });

    expect(asked).toContain(
      '<page_content source="how they write, from their own writing and their choices">\n' +
        'Short sentences.\nWrites “I”, not “we”.\n',
    );
    expect(asked).toContain(
      '<page_content source="letter 1, as fillfree wrote it">\nI am keen to join.\n',
    );
    expect(asked).toContain(
      '<page_content source="letter 1, as they left it">\nI’d like to join.\n',
    );
    expect(asked).toContain(
      '<page_content source="letter 2, as they left it">\nI’d like to talk.\n',
    );
    expect(asked).not.toContain('older letter');
    expect(asked).toContain('Letters fillfree wrote for them before are given');
    expect(asked).toContain('Spell as how they write says');
    expect((await sent(OF)).asked).not.toContain('Letters fillfree wrote');
  });

  it('sends each job whole or not at all, and nothing with nothing to write from', () => {
    const { text, tags } = resumeOf(PLANNER, 250);
    expect([...tags.keys()]).toEqual(['J1']);
    expect(text).not.toContain('Harbour Ferries');
    expect(text).not.toContain('Rota Board');

    const empty = Profile.parse({ ...PLANNER, experience: [], projects: [] });
    expect(letterRequest({ ...OF, profile: empty, profiles: [empty], entries: [] })).toBe(
      undefined,
    );
    // Nor a story told at a job this profile doesn't have.
    expect(letterRequest({ ...OF, profile: empty, profiles: [empty] })).toBe(undefined);
  });

  it('has the resume in words for a story’s request, with no tags and no contact details', () => {
    const words = resumeWords(PLANNER);
    expect(words).toContain('\nRoute Planner, Northwind Freight, Leeds, April 2021 to now\n');
    expect(words).toContain('\nRota Board\n');
    expect(words).not.toMatch(/\[[JP]\d/);
    expect(words).not.toContain('ines.marlow');
    // Held to what says who’s telling it, however long their resume is.
    const [job] = PLANNER.experience;
    const highlights = Array.from(
      { length: 25 },
      (_, at) => `Planned the routes of depot ${String(at)} by hand`,
    );
    const long = Profile.parse({
      ...PLANNER,
      experience: ['j1', 'j2', 'j3', 'j4'].map((id) => ({ ...job, id, highlights })),
    });
    expect(resumeOf(long).text.length).toBeGreaterThan(3500);
    expect(resumeWords(long).length).toBeLessThanOrEqual(3500);
  });

  it('asks for one paragraph again, with the letter as it is now and what it tells', async () => {
    const letter = [
      'I’d like the planner role.',
      'At Northwind Freight I plan routes, and my manager, Tunde, helped.',
      'I’d like to talk.',
    ];
    const request = againRequest(OF, letter, 1, { part: 'job', id: 'x1' });
    if (request === undefined) throw new Error('No request.');
    const provider = scriptedProvider([{ value: { words: 'New words.' } }]);
    await request.task.run(provider);
    const [system, user] = provider.requests[0]?.messages ?? [];

    expect(system?.content).toContain('You write one paragraph of a cover letter for a job again');
    expect(user?.content).toContain(
      '<page_content source="the letter as it is now">\n1. I’d like the planner role.\n\n' +
        '2. At Northwind Freight I plan routes, and my manager helped.\n\n3. I’d like to talk.\n',
    );
    expect(user?.content).toContain('Write paragraph 2 again, telling [J1] alone.');
    expect(user?.content).not.toContain('Tunde');
    expect(request.from).toEqual({ part: 'job', id: 'x1' });
  });

  it('asks the opening again as one, and sends a paragraph’s story first', async () => {
    const letter = ['Opening.', 'A story.', 'Closing.'];
    const ferry = story([['moved every route off a flooded depot in a night', true]]);
    const opening = againRequest(OF, letter, 0, { part: 'opening' });
    const told = againRequest({ ...OF, entries: [FLOOD, ferry, QUIZ] }, letter, 1, {
      part: 'story',
      entry: QUIZ.id,
      under: { part: 'job', id: 'x1' },
    });
    if (opening === undefined || told === undefined) throw new Error('No request.');
    const asked = async (task: typeof opening.task) => {
      const provider = scriptedProvider([{ value: { words: 'New words.' } }]);
      await task.run(provider);
      return provider.requests[0]?.messages[1]?.content ?? '';
    };

    expect(await asked(opening.task)).toContain(
      'Write paragraph 1 again: the opening, naming the role and what draws them to it',
    );
    // The quiz shares none of the posting's words, but it's the paragraph's own story.
    expect(told.sent.tags.get('T1')).toMatchObject({ part: 'story', entry: QUIZ });
    expect(await asked(told.task)).toContain('Write paragraph 2 again, telling [T1] alone.');
  });

  it('tells a paragraph’s story under the job it’s at now, where it has moved', () => {
    const moved = story([['moved every route off a flooded depot in a night', true]], {
      where: { kind: 'job', name: 'Harbour Ferries' },
    });
    const was = { part: 'story', entry: moved.id, under: { part: 'job', id: 'x1' } } as const;
    const again = againRequest({ ...OF, entries: [moved] }, ['Opening.', 'A story.'], 1, was);
    expect(again?.from).toEqual({ ...was, under: { part: 'job', id: 'x2' } });
  });

  it('writes from the profile as a whole where its story can’t be sent now', () => {
    const gone = { part: 'story', entry: 'gone', under: { part: 'job', id: 'x1' } } as const;
    expect(againRequest(OF, ['Opening.', 'A story.'], 1, gone)?.from).toEqual({ part: 'profile' });
    expect(againRequest(OF, ['Opening.'], 3, { part: 'opening' })).toBe(undefined);
  });
});
