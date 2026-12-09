import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { keepNoAiChoice, noAiChoiceAt } from './no-ai-choice';

let db: AppDb;
let settings: SettingsRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

describe('what they chose where an employer asks them not to use AI (SPEC 2.4)', () => {
  it('has nothing for a company until they choose there', async () => {
    expect(await noAiChoiceAt(settings, 'Harbour Ferries')).toBeUndefined();
  });

  it('keeps it for the company, however its name is written, and after a restart', async () => {
    await keepNoAiChoice(settings, 'Practice Studio, Inc.', 'myself');
    expect(await noAiChoiceAt(settings, 'Practice Studio')).toBe('myself');

    db.close();
    const reopened = new SettingsRepository(new AppDb(db.name));
    expect(await noAiChoiceAt(reopened, 'practice studio')).toBe('myself');
  });

  it('keeps each company’s own, and the last choice made at one', async () => {
    await keepNoAiChoice(settings, 'Harbour Ferries', 'myself');
    await keepNoAiChoice(settings, 'Coastal Crossings', 'their-ai');
    await keepNoAiChoice(settings, 'Harbour Ferries', 'their-ai');

    expect(await noAiChoiceAt(settings, 'Harbour Ferries')).toBe('their-ai');
    expect(await noAiChoiceAt(settings, 'Coastal Crossings')).toBe('their-ai');
    expect(await noAiChoiceAt(settings, 'Pier Cafe')).toBeUndefined();
  });

  it('has nothing for a company whose key every object has, until they choose there', async () => {
    // Keys are lowercase, so "constructor" is the one an object has of itself.
    expect(await noAiChoiceAt(settings, 'Constructor GmbH')).toBeUndefined();
    await keepNoAiChoice(settings, 'Constructor GmbH', 'myself');
    expect(await noAiChoiceAt(settings, 'Constructor')).toBe('myself');
  });

  it('keeps nothing for a name with no words, and a long one under its first 200 characters', async () => {
    expect(await keepNoAiChoice(settings, ' , ', 'myself')).toBe(false);
    expect(await settings.get('noAiChoices')).toEqual({});

    const long = `Harbour ${'Ferries '.repeat(40)}`;
    expect(await keepNoAiChoice(settings, long, 'myself')).toBe(true);
    expect(await noAiChoiceAt(settings, long)).toBe('myself');
  });
});
