import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { STARTER_EMPLOYERS } from '../feed/starter';
import { AppDb } from './db';
import { isValidSetting, SETTING_KEYS, settingDefault, SettingsRepository } from './settings';

let db: AppDb;
let settings: SettingsRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  db.close();
  await Dexie.delete(db.name);
});

describe('SettingsRepository', () => {
  it.each(SETTING_KEYS)('has a default for %s that its own schema accepts', (key) => {
    expect(isValidSetting(key, settingDefault(key))).toBe(true);
  });

  it('returns the defaults before anything is saved', async () => {
    expect(await settings.get('theme')).toBe('system');
    expect(await settings.get('onboardingCompletedAt')).toBeNull();
  });

  it('has the totals on from install, and off in a build made with the setting until turned on', async () => {
    expect(await settings.get('totalsOn')).toBe(true);

    vi.stubEnv('WXT_TOTALS_OFF', 'true');
    expect(await settings.get('totalsOn')).toBe(false);
    await settings.set('totalsOn', true);
    expect(await settings.get('totalsOn')).toBe(true);
  });

  it('remembers the kinds of question not to ask about again, after a restart too', async () => {
    await settings.set('notAskedKinds', ['opinion']);
    db.close();
    const reopened = new AppDb(db.name);
    expect(await new SettingsRepository(reopened).get('notAskedKinds')).toEqual(['opinion']);
    reopened.close();
  });

  it('saves and reads a value', async () => {
    await settings.set('theme', 'dark');
    await settings.set('onboardingCompletedAt', 1_764_268_800_000);
    expect(await settings.get('theme')).toBe('dark');
    expect(await settings.getAll()).toEqual({
      theme: 'dark',
      totalsOn: true,
      onboardingCompletedAt: 1_764_268_800_000,
      onboardingStep: null,
      onboardingDone: [],
      setupHiddenInPanel: false,
      aiConnections: [],
      answersAskLater: [],
      workIn: null,
      defaultConnection: null,
      deletedSends: [],
      aiSpent: {},
      aiLimits: {},
      chatGptPlanNoticeShown: false,
      asksShown: [],
      linkedInUsed: [],
      formUsed: false,
      agentUsed: false,
      resumeImport: null,
      profileInUse: null,
      resumeText: null,
      resumeTemplate: 'plain',
      feedEmployers: STARTER_EMPLOYERS,
      boardPlaces: null,
      boardSeenAt: 0,
      startupJobsSeenAt: 0,
      feedSeenAt: 0,
      savedSearches: [],
      feedReadAt: {},
      agentMode: 'review-before-submit',
      filledBefore: false,
      queueOn: false,
      queueCountsFrom: 0,
      queueHeldUntil: 0,
      notAskedKinds: [],
      queueAtOnce: 2,
      agentDailyCap: 10,
      voiceChosen: {},
      writingPolish: 'polish',
      twoVersionsShown: 0,
      noAiChoices: {},
      calendars: [],
      remindersOn: true,
      remindedOn: '',
      weeklyGoal: null,
      dashboardVisits: null,
    });
  });

  it('keeps the places whose jobs they see: countries, nowhere said, or everywhere', async () => {
    for (const places of [
      ['SE', 'unsaid'],
      ['everywhere'],
      ['everywhere', 'but:DE', 'but:unsaid'],
      [],
    ]) {
      await settings.set('boardPlaces', places);
      expect(await settings.get('boardPlaces')).toEqual(places);
    }
    for (const none of ['somewhere', 'but:', 'but:everywhere', 'but:DE,SE']) {
      await expect(settings.set('boardPlaces', [none])).rejects.toBeInstanceOf(ZodError);
    }
  });

  it('keeps what they chose of how fillfree writes as them, a trait at a time', async () => {
    await settings.set('voiceChosen', { spelling: 'american', self: 'we' });
    await settings.set('writingPolish', 'close');
    expect(await settings.get('voiceChosen')).toEqual({ spelling: 'american', self: 'we' });
    expect(await settings.get('writingPolish')).toBe('close');
    // @ts-expect-error: the type already forbids this; the check is for callers outside TypeScript.
    await expect(settings.set('voiceChosen', { spelling: 'canadian' })).rejects.toBeInstanceOf(
      ZodError,
    );
  });

  it('rejects a value of the wrong shape and keeps the old one', async () => {
    await settings.set('theme', 'light');
    // @ts-expect-error: the type already forbids this; the check is for callers outside TypeScript.
    await expect(settings.set('theme', 'sepia')).rejects.toBeInstanceOf(ZodError);
    expect(await settings.get('theme')).toBe('light');
  });

  it('falls back to the default when a stored value is no longer valid', async () => {
    await db.settings.put({ key: 'theme', value: 'sepia' });
    expect(await settings.get('theme')).toBe('system');
    expect((await settings.getAll()).theme).toBe('system');
  });

  it('changes a setting from what is stored, so two pages changing it at once both count', async () => {
    const settings = new SettingsRepository(db);
    const other = new SettingsRepository(db);

    await Promise.all([
      settings.update('onboardingDone', (done) => [...done, 'resume']),
      other.update('onboardingDone', (done) => [...done, 'ai']),
    ]);

    expect([...(await settings.get('onboardingDone'))].sort()).toEqual(['ai', 'resume']);
  });
});
