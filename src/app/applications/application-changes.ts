import type { RecordsRepository } from '../../tracker/records-repository';

/** What the person changes on an application's page, each part kept on its own. */
export type ApplicationChanges = Pick<
  RecordsRepository,
  'note' | 'add' | 'replace' | 'take' | 'giveBack'
>;
