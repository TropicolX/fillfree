import type { SettingsRepository } from '../storage/settings';
import type { Employer } from './employer-board';
import { STARTER_EMPLOYERS } from './starter';

/**
 * The employers whose own boards the feed reads (SPEC 4.3): those the person chose. Until they've
 * chosen any, those fillfree starts with where they turned the job board off, and none where it's
 * on, as it has their jobs.
 */
export async function employersInFeed(
  settings: Pick<SettingsRepository, 'get'>,
): Promise<readonly Employer[]> {
  const [chosen, places] = await Promise.all([
    settings.get('feedEmployers'),
    settings.get('boardPlaces'),
  ]);
  return chosen ?? (places?.length === 0 ? STARTER_EMPLOYERS : []);
}
