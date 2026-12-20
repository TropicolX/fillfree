import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../ai/errors';
import { scriptedProvider } from '../ai/scripted-provider';
import type { ProfileInput } from '../profiles/profile';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { FILLED_BY_AI, type Fill } from './ai-fill';
import { applyFills, fillWithAi } from './fill-with-ai';
import type { ResumeSummary } from './summary';

let db: AppDb;
let profiles: ProfilesRepository;
let settings: SettingsRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  profiles = new ProfilesRepository(db);
  settings = new SettingsRepository(db);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/* A made-up person's resume, as fillfree's readers give its text, and what code read from it. */
const RESUME = [
  'ADA OKAFOR',
  'Parcel, Senior Designer',
  'Summer 2019 – March 2021',
  'Kumo — Designer',
  'Summer 2017 – now',
  'SKILLS',
  'Figma · Prototyping',
].join('\n');

const READ: ProfileInput = {
  name: 'Designer',
  contact: { fullName: 'Ada Okafor' },
  headline: 'Product Designer',
  summary: 'Designs checkouts.',
  experience: [
    { id: 'experience-0', title: 'Parcel', company: 'Senior Designer', start: null, end: null },
    { id: 'experience-1', title: 'Designer', company: 'Kumo', start: null, end: null },
  ],
};

/** Onboarding's read of RESUME: its profile, summary and text, as import leaves them. */
async function imported(read: ProfileInput = READ): Promise<ResumeSummary> {
  const profile = await profiles.create(read);
  const summary: ResumeSummary = {
    fileName: 'ada-okafor.pdf',
    size: 182_000,
    readAt: 1_764_000_000_000,
    profileId: profile.id,
    counts: { roles: 2, degrees: 0, skills: 0 },
    unsure: [
      { field: 'contact.fullName', reason: 'changed from all capitals' },
      {
        field: 'experience.experience-0.title',
        reason: 'check which is the role and which the company',
      },
      { field: 'experience.experience-0.dates', reason: 'the dates were unclear' },
      { field: 'experience.experience-1.dates', reason: 'the dates were unclear' },
    ],
  };
  await settings.set('resumeImport', summary);
  await settings.set('resumeText', RESUME);
  return summary;
}

const fill = (field: string, value: string, quote: string): Fill => ({ field, value, quote });

/** The person's AI, answering `fills` once; `meanwhile` runs while it "reads". */
function ai(fills: Fill[], meanwhile: () => Promise<unknown> = () => Promise.resolve()) {
  const provider = scriptedProvider([{ value: { fills } }]);
  return {
    provider,
    run: async (task: Parameters<Parameters<typeof fillWithAi>[0]['run']>[0]) => {
      await meanwhile();
      return (await task.run(provider)).value;
    },
  };
}

describe("filling in what code missed with the person's AI", () => {
  it('fills the gaps from the resume, marks each for the person to check, and counts again', async () => {
    const { profileId } = await imported();
    const { run } = ai([
      fill('contact.fullName', 'Ada Okafor', 'ADA OKAFOR'),
      fill('experience.experience-0.title', 'Senior Designer', 'Parcel, Senior Designer'),
      fill('experience.experience-0.company', 'Parcel', 'Parcel, Senior Designer'),
      fill('experience.experience-0.start', '2019', 'Summer 2019 – March 2021'),
      fill('experience.experience-0.end', '2021-03', 'Summer 2019 – March 2021'),
      fill('experience.experience-1.start', '2017', 'Summer 2017 – now'),
      fill('experience.experience-1.end', 'present', 'Summer 2017 – now'),
      fill('skills', 'Figma', 'Figma · Prototyping'),
      fill('skills', 'Prototyping', 'Figma · Prototyping'),
    ]);

    expect(await fillWithAi({ profiles, settings, run, now: () => 1_764_000_100_000 })).toBe(9);

    expect(await profiles.get(profileId)).toMatchObject({
      experience: [
        { title: 'Senior Designer', company: 'Parcel', start: '2019', end: '2021-03' },
        { title: 'Designer', start: '2017', end: null, current: true },
      ],
      skills: [{ name: 'Figma' }, { name: 'Prototyping' }],
    });
    expect(await settings.get('resumeImport')).toMatchObject({
      counts: { roles: 2, degrees: 0, skills: 2 },
      unsure: [
        { field: 'contact.fullName', reason: FILLED_BY_AI },
        { field: 'experience.experience-0.title', reason: FILLED_BY_AI },
        { field: 'experience.experience-0.dates', reason: FILLED_BY_AI },
        { field: 'experience.experience-1.dates', reason: FILLED_BY_AI },
        { field: 'skills', reason: FILLED_BY_AI },
      ],
      aiFilledAt: 1_764_000_100_000,
    });
  });

  it('runs once for each resume', async () => {
    await imported();
    const { run, provider } = ai([fill('skills', 'Figma', 'Figma · Prototyping')]);
    await fillWithAi({ profiles, settings, run });

    // The script holds no second answer, so a second request would fail the test.
    expect(await fillWithAi({ profiles, settings, run })).toBe(0);
    expect(provider.requests).toHaveLength(1);
  });

  it('keeps what the person changed while the AI read, and their doubt stays', async () => {
    const { profileId } = await imported();
    const { run } = ai([fill('contact.fullName', 'Ada Okafor', 'ADA OKAFOR')], () =>
      profiles.update(profileId, (current) => ({
        ...current,
        contact: { ...current.contact, fullName: 'Ada O.' },
      })),
    );

    expect(await fillWithAi({ profiles, settings, run })).toBe(0);

    expect((await profiles.get(profileId))?.contact.fullName).toBe('Ada O.');
    expect((await settings.get('resumeImport'))?.unsure[0]).toEqual({
      field: 'contact.fullName',
      reason: 'changed from all capitals',
    });
  });

  it('puts a fill on the role it was for, even when the person removed one before it', async () => {
    const { profileId } = await imported();
    const { run } = ai(
      [
        fill('experience.experience-0.start', '2019', 'Summer 2019 – March 2021'),
        fill('experience.experience-1.start', '2017', 'Summer 2017 – now'),
      ],
      () =>
        profiles.update(profileId, (current) => ({
          ...current,
          experience: current.experience.slice(1),
        })),
    );

    expect(await fillWithAi({ profiles, settings, run })).toBe(1);

    expect((await profiles.get(profileId))?.experience).toMatchObject([
      { company: 'Kumo', start: '2017' },
    ]);
  });

  it('drops a fill for a role the person removed, even one whose part was empty', async () => {
    const { profileId } = await imported({
      ...READ,
      experience: [
        { id: 'experience-0', title: '', company: 'Parcel', start: null, end: null },
        { id: 'experience-1', title: 'Designer', company: 'Kumo', start: null, end: null },
      ],
    });
    const { run } = ai(
      [fill('experience.experience-0.title', 'Senior Designer', 'Parcel, Senior Designer')],
      () =>
        profiles.update(profileId, (current) => ({
          ...current,
          experience: current.experience.slice(1),
        })),
    );

    expect(await fillWithAi({ profiles, settings, run })).toBe(0);

    expect((await profiles.get(profileId))?.experience).toMatchObject([{ title: 'Designer' }]);
  });

  it("drops only a role's value the profile can't hold, and keeps the rest", async () => {
    const { profileId } = await imported();
    const before = await profiles.get(profileId);
    if (!before) throw new Error('no profile');
    const long = 'Senior Designer '.repeat(16);

    const { profile, applied } = applyFills(before, before, [
      fill('experience.experience-0.title', long, long),
      fill('experience.experience-1.start', '2017', 'Summer 2017 – now'),
    ]);

    expect(applied.map(({ field }) => field)).toEqual(['experience.experience-1.start']);
    expect(profile.experience).toMatchObject([{ title: 'Parcel' }, { start: '2017' }]);
  });

  it('puts back a start that would come after its end', async () => {
    const { profileId } = await imported();
    const { run } = ai([
      fill('experience.experience-0.start', '2021', 'Summer 2019 – March 2021'),
      fill('experience.experience-0.end', '2019', 'Summer 2019 – March 2021'),
    ]);

    expect(await fillWithAi({ profiles, settings, run })).toBe(0);

    expect((await profiles.get(profileId))?.experience[0]).toMatchObject({
      start: null,
      end: null,
    });
  });

  it('asks nothing when code missed nothing, and leaves a newer resume be', async () => {
    const { profileId, readAt } = await imported({ ...READ, experience: [] });
    await settings.update('resumeImport', (summary) => summary && { ...summary, unsure: [] });
    await profiles.update(profileId, { skills: [{ id: 'skill-0', name: 'Figma', category: '' }] });
    const quiet = ai([]);

    expect(await fillWithAi({ profiles, settings, run: quiet.run })).toBe(0);
    expect(quiet.provider.requests).toHaveLength(0);
    expect((await settings.get('resumeImport'))?.aiFilledAt).toBeDefined();

    // Another resume read while the AI was reading: its summary is left as it is.
    await imported();
    const newer = { ...(await settings.get('resumeImport')), readAt: readAt + 1 } as ResumeSummary;
    const { run } = ai([fill('skills', 'Figma', 'Figma · Prototyping')], () =>
      settings.set('resumeImport', newer),
    );
    await fillWithAi({ profiles, settings, run });
    expect(await settings.get('resumeImport')).toEqual(newer);
  });

  it('throws when the AI fails, and leaves it to run another time', async () => {
    await imported();
    const failure = new ProviderError('network', 'No network.');

    await expect(
      fillWithAi({ profiles, settings, run: () => Promise.reject(failure) }),
    ).rejects.toBe(failure);
    expect((await settings.get('resumeImport'))?.aiFilledAt).toBeUndefined();
  });
});
