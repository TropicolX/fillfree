import { describe, expect, it } from 'vitest';
import type { TemplateId } from '../../documents/template-ids';
import { KeptLetter } from '../../letters/kept-letters';
import { Profile } from '../../profiles/profile';
import { letterHere } from './letter-here';

/* Their cover letter for the job at a form's address, as the file "Fill it" attaches. */

const ADDRESS = 'https://jobs.example/practice-studio/harbour-pilot';
const STAMP = 'posting-1';

const PERSON = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 5,
  name: 'Harbour work',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
});

const kept = (paragraphs: readonly string[], profile = PERSON.updatedAt) =>
  KeptLetter.parse({
    key: `job-1\u0000${PERSON.id}`,
    jobId: 'job-1',
    profileId: PERSON.id,
    posting: STAMP,
    profile,
    at: 1,
    job: { title: 'Harbour Pilot', company: 'Practice Studio', place: 'Leeds' },
    frame: {
      date: '12 December 2026',
      to: ['Practice Studio', 'Leeds'],
      greeting: 'Dear hiring team at Practice Studio,',
      signOff: 'Kind regards,',
      name: 'Linnea Haverkamp',
    },
    paragraphs: paragraphs.map((words) => ({ words, flags: [] })),
    planted: [],
  });

interface Given {
  letter?: KeptLetter | undefined;
  changed?: boolean;
  jobId?: string | undefined;
  stamp?: string | undefined;
}

/**
 * The lookup over stand-ins: job-1 at ADDRESS, its posting at STAMP, and a letter kept for it,
 * where `given` doesn't say otherwise (an `undefined` in it says there's none).
 */
function world(given: Given = {}) {
  const letter = 'letter' in given ? given.letter : kept(['I bring ships in.', 'Gladly.']);
  const changed = given.changed ?? false;
  const jobId = 'jobId' in given ? given.jobId : 'job-1';
  const stamp = 'stamp' in given ? given.stamp : STAMP;
  const asked: string[] = [];
  const made: string[][] = [];
  let template: TemplateId = 'plain';
  const lookup = letterHere({
    recordAt: (address) => Promise.resolve(address === ADDRESS ? { jobId } : undefined),
    stampAt: (id) => {
      asked.push(`stamp ${id}`);
      return Promise.resolve(stamp);
    },
    letterOf: (id, profile, posting) => {
      asked.push(`letter ${id} ${profile.id} ${posting}`);
      return Promise.resolve(letter === undefined ? undefined : { letter, changed });
    },
    template: () => Promise.resolve(template),
    pdf: (chosen, _profile, _frame, paragraphs, title) => {
      made.push([chosen, title, ...paragraphs]);
      return Promise.resolve(new Uint8Array([37, 80, 68, 70]));
    },
  });
  return {
    lookup,
    asked,
    made,
    choose: (id: TemplateId) => {
      template = id;
    },
  };
}

describe('the cover letter "Fill it" attaches', () => {
  it('is the job’s kept letter as a PDF named for them and the employer, with its words counted', async () => {
    const { lookup, asked, made } = world();

    const letter = await lookup(ADDRESS, PERSON);

    expect(letter).toEqual({
      file: {
        name: 'Linnea Haverkamp, cover letter, Practice Studio.pdf',
        type: 'application/pdf',
        data: 'JVBERg==',
      },
      words: 5,
      changed: false,
    });
    expect(asked).toEqual(['stamp job-1', `letter job-1 p1 ${STAMP}`]);
    expect(made).toEqual([
      ['plain', 'Linnea Haverkamp, cover letter, Practice Studio', 'I bring ships in.', 'Gladly.'],
    ]);
  });

  it.each([
    ['the page’s job isn’t known', { jobId: undefined }],
    ['no letter is kept for the job', { letter: undefined }],
    ['the letter kept has no words yet', { letter: kept(['', ' ']) }],
  ])('is none where %s', async (_why, given: Given) => {
    const { lookup, made } = world(given);

    expect(await lookup(ADDRESS, PERSON)).toBeUndefined();
    expect(await lookup('https://jobs.example/elsewhere', PERSON)).toBeUndefined();
    expect(made).toEqual([]);
  });

  it('says it changed where the posting or the profile did, as its page says', async () => {
    expect(await world({ changed: true }).lookup(ADDRESS, PERSON)).toMatchObject({
      changed: true,
    });
  });

  it('with no posting kept to compare, says it changed only where the profile did', async () => {
    // The store's comparison against an empty stamp would say the posting changed.
    const same = world({ stamp: undefined, changed: true });
    const older = world({ stamp: undefined, changed: true, letter: kept(['Gladly.'], 2) });

    expect(await same.lookup(ADDRESS, PERSON)).toMatchObject({ changed: false });
    expect(same.asked).toEqual(['stamp job-1', 'letter job-1 p1 ']);
    expect(await older.lookup(ADDRESS, PERSON)).toMatchObject({ changed: true });
  });

  it('makes the PDF once while nothing in it changes, and again when something does', async () => {
    const { lookup, made, choose } = world();

    const first = await lookup(ADDRESS, PERSON);
    const again = await lookup(ADDRESS, PERSON);
    choose('classic');
    await lookup(ADDRESS, PERSON);
    await lookup(ADDRESS, Profile.parse({ ...PERSON, updatedAt: 6 }));

    expect(again?.file).toBe(first?.file);
    expect(made.map(([template]) => template)).toEqual(['plain', 'classic', 'classic']);
  });
});
