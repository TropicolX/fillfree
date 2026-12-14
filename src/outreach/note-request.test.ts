import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { FLOOD, OF, PLANNER, QUIZ, story } from '../letters/letter.fixture';
import { Profile } from '../profiles/profile';
import { NOTE_TASK, noteRequest, type NoteOf } from './note-request';

/* A made-up planner writing to someone at Practice Studio, from the letter's fixtures. */

const NOTE: NoteOf = {
  ...OF,
  role: 'Recruiter',
  applied: true,
  why: 'What draws me here is the product. I grew up on their deliveries.',
};

/** What a note's request sends: its instructions, and the rest. */
async function sent(of: NoteOf) {
  const request = noteRequest(of);
  if (request === undefined) throw new Error('No request.');
  const provider = scriptedProvider([{ value: { subject: '', words: '' } }]);
  await request.task.run(provider);
  const messages = provider.requests[0]?.messages ?? [];
  return {
    request,
    asked: messages.find(({ role }) => role === 'user')?.content ?? '',
    system: messages.find(({ role }) => role === 'system')?.content ?? '',
  };
}

describe('the request that writes a note to someone at the company (SPEC 4.10)', () => {
  it('sends the job, what the person does, what drew them, the resume and one story', async () => {
    const { asked, system, request } = await sent(NOTE);

    expect(request.task.name).toBe(NOTE_TASK);
    expect(asked).toContain(
      '<page_content source="the job">\nTransport Planner, Practice Studio, Leeds\n',
    );
    expect(asked).toContain(
      '<page_content source="what the person the note is to does">\nRecruiter\n',
    );
    expect(asked).toContain('Practice Studio delivers groceries to 200,000 homes');
    expect(asked).toContain(
      '<page_content source="what drew them to the job, in their words">\n' +
        'What draws me here is the product. I grew up on their deliveries.\n',
    );
    expect(asked).toContain('[J1] Route Planner, Northwind Freight, Leeds, April 2021 to now');
    // One story, the one that fits the posting best, by its confirmed facts alone.
    expect(asked).toContain(
      '<page_content source="the person’s story">\n[T1] At Northwind Freight (J1): moved every ' +
        'route from a flooded depot to the other two in one night\n',
    );
    expect(asked).not.toContain('office quiz');
    expect(asked).not.toContain('200 hours');
    expect(asked).toContain('They’ve applied for the job above.');
    // Never their contact details, and nothing of the job's in fillfree's own instructions.
    expect(asked).not.toContain('ines.marlow');
    expect(system).not.toContain('Practice Studio');
    expect(system).toContain('fillfree adds the greeting and the sign-off itself');
    expect(system).toContain('under 110 words');
  });

  it('says they’re applying where they haven’t applied, and leaves out what isn’t kept', async () => {
    const { asked } = await sent({ ...NOTE, applied: false, role: undefined, why: '' });

    expect(asked).toContain('They haven’t applied for the job above yet, and are applying.');
    expect(asked).not.toContain('what the person the note is to does');
    expect(asked).not.toContain('what drew them');
  });

  it('says other people in what drew them by who they are, and sums by how big', async () => {
    const { asked } = await sent({
      ...NOTE,
      why: 'My manager, Tunde Bakare, told me about it. I’d take a cut from £48,500.',
    });

    expect(asked).not.toContain('Tunde');
    expect(asked).not.toContain('48,500');
    expect(asked).toContain('My manager told me about it.');
  });

  it('sends neither of two facts that disagree until the person says which is right', async () => {
    const four = story([
      ['led 4 people the night the depot flooded', true],
      ['moved every route to the other two depots', true],
    ]);
    const six = story([['led 6 people the night the depot flooded', true]]);
    const { asked } = await sent({ ...NOTE, entries: [four, six] });

    expect(asked).toContain('(J1): moved every route to the other two depots\n');
    expect(asked).not.toContain('4 people');
    expect(asked).not.toContain('6 people');
  });

  it('chooses the story by the role’s name where there’s no posting', async () => {
    const rota = story([['planned every transport rota for the winter', true]]);
    const { asked } = await sent({ ...NOTE, parts: [], entries: [QUIZ, rota] });

    expect(asked).not.toContain('job posting');
    expect(asked).toContain('[T1] At Northwind Freight (J1): planned every transport rota');
  });

  it('asks nothing where there’s nothing of theirs to write from', () => {
    const empty = Profile.parse({ ...PLANNER, experience: [], projects: [] });
    const bare = { ...NOTE, profile: empty, profiles: [empty], entries: [] };

    expect(noteRequest({ ...bare, why: '' })).toBe(undefined);
    // What drew them is enough for a note, as a story is.
    expect(noteRequest(bare)).not.toBe(undefined);
    expect(noteRequest({ ...bare, why: '', entries: [FLOOD] })).toBe(undefined);
  });
});
