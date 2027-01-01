import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import type { PostingPart } from '../boards/description';
import { askedOf, type Answering, type Told } from '../writing/write';
import { jobReads } from './job-reads';

/* What fillfree reads of the job at an application's address, for a made-up employer's posting. */

const AT = 'https://job-boards.greenhouse.io/harbourferries/jobs/4100';
const RULE = 'Please do not use AI tools to write your answers.';

/** The reads, with a posting whose lines are these, and how many times its board was read. */
function reads(
  lines: readonly string[] | undefined,
  { jobId, company }: { jobId?: string; company?: string } = {},
) {
  let read = 0;
  const given = jobReads({
    recordAt: () => Promise.resolve(jobId === undefined ? undefined : { jobId }),
    jobAt: (id) => Promise.resolve(id === jobId && company !== undefined ? { company } : undefined),
    read: () => {
      read += 1;
      const parts: PostingPart[] | undefined =
        lines === undefined ? undefined : [{ headings: ['How to apply'], lines }];
      return Promise.resolve(parts);
    },
  });
  return { ...given, read: () => read };
}

describe('what fillfree reads of the job at an application’s address', () => {
  it('finds the posting’s sentence asking for no AI, reading its board once', async () => {
    const at = reads(['Harbour Ferries keeps 12 islands connected.', RULE]);

    expect(await at.noAiAskedAt(AT)).toBe(RULE);
    await at.postingFor(AT);
    expect(at.read()).toBe(1);
  });

  it('finds none where the posting doesn’t ask, can’t be read, or isn’t on a board it knows', async () => {
    expect(await reads(['Harbour Ferries keeps 12 islands connected.']).noAiAskedAt(AT)).toBe(
      undefined,
    );
    expect(await reads(undefined).noAiAskedAt(AT)).toBeUndefined();
    expect(await reads([RULE]).noAiAskedAt('https://harbourferries.example/careers')).toBe(
      undefined,
    );
  });

  it('names the company from the job the tracker knows it by, else from the posting', async () => {
    const posted = reads(['Harbour Ferries keeps 12 islands connected.']);
    expect((await posted.companyAt(AT))?.name).toBe('Harbour Ferries');

    const known = reads(['Harbour Ferries keeps 12 islands connected.'], {
      jobId: 'job-7',
      company: 'Harbour Ferries Ltd',
    });
    expect((await known.companyAt(AT))?.name).toBe('Harbour Ferries Ltd');
    // The job named it, so the posting wasn't read for it.
    expect(known.read()).toBe(0);
  });
});

/** A question too short to tell its language: it says too few of German's everyday words. */
const ABOUT = 'Erzähl uns von dir.';
/** A made-up posting in German. */
const GERMAN = ['Wir suchen eine Person, die mit uns und unseren Kunden arbeitet.'];

/** A draft of a made-up note about them, or of something else they told, for a question. */
const answering = (question: string, shelf = 'about-me'): Answering => ({
  question,
  entry: BankEntry.parse({
    id: 'note-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf,
    words: 'I grew up on the island ferries.',
  }) as Told,
});

describe('a draft’s posting, for the language of its answer', () => {
  it('gives a question too short to tell its language its posting, read once with the rest', async () => {
    const at = reads(GERMAN);

    const given = await at.withPostingAt(answering(ABOUT), AT);

    expect(askedOf(answering(ABOUT)).language).toBe('en');
    expect(askedOf(given).language).toBe('de');
    await at.noAiAskedAt(AT);
    expect(at.read()).toBe(1);
  });

  it('leaves it as it was where the question tells its own, there’s no page, or no posting is read', async () => {
    const own = reads(GERMAN);
    const asked = answering('What draws you to working on the water?');
    expect(await own.withPostingAt(asked, AT)).toEqual(asked);
    // Its posting wasn't read for it.
    expect(own.read()).toBe(0);

    expect(await reads(GERMAN).withPostingAt(answering(ABOUT), undefined)).toEqual(
      answering(ABOUT),
    );
    expect(await reads(undefined).withPostingAt(answering(ABOUT), AT)).toEqual(answering(ABOUT));
    expect(
      await reads(GERMAN).withPostingAt(answering(ABOUT), 'https://harbourferries.example/careers'),
    ).toEqual(answering(ABOUT));
  });

  it('leaves it as it was where reading the posting fails', async () => {
    const failing = jobReads({
      recordAt: () => Promise.resolve(undefined),
      jobAt: () => Promise.resolve(undefined),
      read: () => Promise.reject(new Error('The off-screen page closed.')),
    });

    expect(await failing.withPostingAt(answering(ABOUT), AT)).toEqual(answering(ABOUT));
  });
});

describe('the job a story is told for', () => {
  const TIME = 'Tell us about a time you kept a crossing on time.';
  const PAGE = { page: 'Job Application for Dock Scheduler at Harbour Ferries' };
  const LINES = ['You’ll plan the berths with the crew.', 'You’ve kept a rota.'];

  it('is its title, its company and what its posting asks for, whatever the question’s language', async () => {
    const at = reads(LINES);
    const { shown, posting } = await at.withPostingAt(answering(TIME, 'stories'), AT, PAGE);
    expect(shown?.job).toMatchObject({ title: 'Dock Scheduler', company: 'Harbour Ferries' });
    for (const line of LINES) expect(shown?.job?.posting).toContain(line);
    // The question tells its own language, so no posting is given for that.
    expect(posting).toBeUndefined();
    expect(at.read()).toBe(1);
  });

  it('is given to an answer from a card’s taps too, and to no other', async () => {
    const question = 'How do you plan the crossings for a busy week?';
    const at = reads(LINES);
    const note = answering(question, 'how-i-work');
    const tapped = { steps: [{ prompt: 'How?', tapped: [{ name: 'On the board' }] }], at: 0 };
    const { shown } = await at.withPostingAt({ ...note, tapped }, AT, PAGE);
    expect(shown?.job).toMatchObject({ title: 'Dock Scheduler', company: 'Harbour Ferries' });
    expect(at.read()).toBe(1);
    expect(await reads(LINES).withPostingAt(note, AT, PAGE)).toEqual(note);
  });

  it('has the company’s name as the tracker has it, which its title may say after the job', async () => {
    const at = reads(LINES, { jobId: 'job-7', company: 'Kelpline' });
    const { shown } = await at.withPostingAt(
      answering(TIME, 'stories'),
      'https://harbourferries.example/careers/7',
      { page: 'Dock Scheduler - Kelpline' },
    );
    const job = { title: 'Dock Scheduler', company: 'Kelpline', posting: '' };
    expect(shown?.job).toEqual(job);
    // LinkedIn's titles say both, where nothing else does.
    const linked = await reads(undefined).withPostingAt(
      answering(TIME, 'stories'),
      'https://www.linkedin.com/jobs/view/4100/',
      { page: 'Dock Scheduler | Kelpline | LinkedIn' },
    );
    expect(linked.shown?.job).toEqual(job);
  });

  it('has the job’s own title as it is, where that’s what the application is called', async () => {
    for (const address of [
      'https://harbourferries.recruitee.com/o/dock-scheduler-nights',
      'https://harbourferries.teamtailor.com/jobs/41-dock-scheduler',
    ]) {
      const { shown } = await reads(undefined, {
        jobId: 'job-7',
        company: 'Harbour Ferries',
      }).withPostingAt(answering(TIME, 'stories'), address, { job: 'Dock Scheduler - Nights' });
      expect(shown?.job).toEqual({
        title: 'Dock Scheduler - Nights',
        company: 'Harbour Ferries',
        posting: '',
      });
    }
  });

  it('keeps what else the story is told beside', async () => {
    const told: Answering = { ...answering(TIME, 'stories'), shown: { beside: ['I like it.'] } };
    const { shown } = await reads(LINES).withPostingAt(told, AT, PAGE);
    expect(shown?.beside).toEqual(['I like it.']);
  });

  it('is what the page says of it where the posting can’t be read, and none where nothing does', async () => {
    const story = answering(TIME, 'stories');
    const { shown } = await reads(undefined).withPostingAt(story, AT, PAGE);
    expect(shown?.job).toEqual({
      title: 'Dock Scheduler',
      company: 'Harbour Ferries',
      posting: '',
    });
    expect(await reads(LINES).withPostingAt(story, undefined, PAGE)).toEqual(story);
    const nowhere = 'https://harbourferries.example/careers/7';
    expect(await reads(LINES).withPostingAt(story, nowhere)).toEqual(story);
  });

  it('isn’t read for a note, which says the same whoever reads it', async () => {
    const at = reads(LINES);
    const note = answering('What draws you to working on the water?');
    expect(await at.withPostingAt(note, AT, PAGE)).toEqual(note);
    expect(at.read()).toBe(0);
    // Read for its language, and no more said of the job.
    expect((await at.withPostingAt(answering(ABOUT), AT, PAGE)).shown).toBeUndefined();
  });
});
