import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { profileInUse } from '../app/answers';
import { answerJobs } from '../app/feed/jobs-over-port';
import { jobsReader } from '../app/feed/read-jobs';
import { shelfReader } from '../app/feed/shelf-reader';
import { JobsRepository } from '../jobs/jobs-repository';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { getDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';

/**
 * The worker the Jobs page asks for its list (`src/app/feed/jobs-worker.ts`): every job there is, read
 * from what's kept in the browser and gone over here, so the page never waits on it. It asks the
 * network for nothing.
 */
export default defineUnlistedScript(() => {
  const db = getDb();
  const settings = new SettingsRepository(db);
  const jobs = new JobsRepository(db);
  const profiles = new ProfilesRepository(db);
  answerJobs(
    globalThis,
    jobsReader({
      jobs: () => jobs.newestFirst(),
      board: shelfReader({ db, settings, profile: () => profileInUse({ settings, profiles }) }),
      postings: (ids) => db.postings.bulkGet([...ids]),
    }),
  );
});
