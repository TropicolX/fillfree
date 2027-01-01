import { PROVIDERS } from '../ai/providers';
import type { SettingsRepository } from '../storage/settings';
import { type Live, live } from './live';

/**
 * Whether the AI fillfree uses runs on this computer, so that it answers with no connection: the
 * one they chose, or else their first. Not so while that can't be read, as most don't.
 */
export const aiIsHereIn = (settings: Pick<SettingsRepository, 'get'>): Live<boolean> =>
  live(async () => {
    const all = await settings.get('aiConnections');
    const id = await settings.get('defaultConnection');
    const used = all.find((each) => each.id === id) ?? all[0];
    return used !== undefined && PROVIDERS[used.kind].local;
  }, false);
