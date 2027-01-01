import type { Clearable } from '../errors/MakeRoom';
import { clearKeptJobs, hasKeptJobs } from '../job-board/clear-kept';
import type { AppDb } from '../storage/db';
import { settingsAt } from './router';

/**
 * What a page can clear where the computer has no room, and where fewer countries are chosen: on
 * the dashboard, whose address is left out there as it's the page's own.
 */
export const clearableIn = (db: Pick<AppDb, 'shelves' | 'board'>, dashboard = ''): Clearable => ({
  hasJobs: () => hasKeptJobs(db),
  clearJobs: () => clearKeptJobs(db),
  countries: `${dashboard}${settingsAt('jobs')}`,
});
