import { chatGptAccount } from '../ai/chatgpt/browser-account';
import { Connections, forWork, providerFor } from '../ai/connections';
import { UsageLog } from '../ai/usage-log';
import { runOnYourAi } from '../ai/your-ai';
import { profileInUse, queuedAnswers, queueAnswersOf } from '../app/answers';
import { agentPolicy } from '../app/panel/agent-policy';
import type { AgentServices } from '../app/panel/agent-run';
import { agentServices } from '../app/panel/agent-services';
import { jobReads } from '../app/job-reads';
import { applicationAt } from '../app/panel/drafts';
import { runAsks } from '../app/run-asks';
import { runDrafts } from '../app/run-drafts';
import { runJobsLike } from '../app/run-jobs-like';
import { runPicks } from '../app/run-picks';
import { questionsOf } from '../boards/questions';
import { BankRepository } from '../bank/repository';
import { theirsIn } from '../companies/applying';
import { noAiChoiceAt } from '../companies/no-ai-choice';
import { backgroundPostingParts } from '../offscreen/postings';
import { postingAt } from '../boards/posting';
import { whereIsJob } from '../boards/where';
import type { Answers } from '../engine/plan';
import { FilesRepository } from '../files/files-repository';
import { JobsRepository } from '../jobs/jobs-repository';
import { createSiteAccess } from '../permissions/access';
import { ProfilesRepository } from '../profiles/profiles-repository';
import type { QueueItem } from '../queue/item';
import { QueueRepository } from '../queue/queue-repository';
import { SecretStore } from '../secrets/secret-store';
import { getDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { RecordsRepository } from '../tracker/records-repository';
import { ChangesRepository } from '../writing/changes-repository';
import { writeAnswer } from '../writing/checked';
import { openingsFor } from '../writing/openings';

/*
 * The agent's services for a queued application, as the side panel gives its runs
 * theirs: the person's AI, what they've told fillfree, the application's tab, site access, how
 * far the agent may go, and the tracker's record, with the job it's for. Chrome's built-in AI
 * is left out: it's too light to drive a page, and isn't there in the background. Nothing is
 * ringed on the page, as nobody watches a queued run.
 */

/** How long one draft's request may take, as on the side panel, and the picks' for a page. */
const WRITING_TAKES_AT_MOST = 20_000;

/** The services for each queued application's run, in its tab. */
export function queueServices(): (item: QueueItem, tabId: number) => AgentServices {
  const db = getDb();
  const settings = new SettingsRepository(db);
  const secrets = new SecretStore();
  const deps = { secrets, chatgpt: chatGptAccount() };
  const connections = new Connections(settings, secrets);
  const working = forWork(deps, connections);
  const access = createSiteAccess();
  const records = new RecordsRepository(db);
  const usage = new UsageLog(db);
  const sources = {
    settings,
    profiles: new ProfilesRepository(db),
    bank: new BankRepository(db),
    files: new FilesRepository(db),
  };
  const jobs = new JobsRepository(db);
  const changes = new ChangesRepository(db);
  // The queue's applications, for whose names count where an answer is checked (SPEC 4.14).
  const queue = new QueueRepository(db);
  /** The person's answers, for the item's job and the company it's for (`queuedAnswers`). */
  const answersFor = async (item: QueueItem): Promise<Answers> => {
    const [told, job, theirs] = await Promise.all([
      queueAnswersOf(sources),
      item.jobId === undefined ? undefined : jobs.get(item.jobId).catch(() => undefined),
      theirsIn(
        { records, queue, jobs, profiles: sources.profiles, bank: sources.bank },
        item.address,
      ),
    ]);
    return queuedAnswers(told, { address: item.address, job, theirs, own: item.answers });
  };
  // Its postings, read here as the side panel reads them: Chrome's off-screen, as this background
  // has no HTML parser there.
  const readPosting = backgroundPostingParts();
  const whereIs = (address: string) => {
    const posting = postingAt(address);
    return posting === undefined ? Promise.resolve(undefined) : whereIsJob(posting);
  };
  /**
   * An application's drafts: each open question its stories and notes cover, written on their AI
   * from the bank as it is then, with the side panel's request and checks, logged against it.
   */
  const draftsFor = (item: QueueItem) => {
    const application = applicationAt(item.address, item.title);
    return runDrafts({
      entries: () => sources.bank.list(),
      profile: () => profileInUse(sources),
      ...(item.jobId === undefined ? {} : { jobId: item.jobId }),
      polish: () => settings.get('writingPolish'),
      chosen: () => settings.get('voiceChosen'),
      changes: (profileId) => changes.under(profileId),
      // Kept on its row, as each run of it, carried on or after the background slept, is a new one.
      stories: {
        held: async () => (await queue.get(item.id))?.storiesUsed ?? [],
        keep: (used) => queue.storyUsed(item.id, used),
      },
      // How they opened at other applications than this one, its record kept at its own page.
      openings: async (question, _, kind) =>
        openingsFor(await records.list(), question, item.address, kind),
      write: (answering, stop) =>
        writeAnswer(answering, (task) =>
          runOnYourAi(task, {
            connections,
            build: (connection) => providerFor(connection, working),
            log: usage,
            ...(application === undefined ? {} : { application }),
            signal: AbortSignal.any([
              AbortSignal.timeout(WRITING_TAKES_AT_MOST),
              ...(stop === undefined ? [] : [stop]),
            ]),
          }),
        ),
    });
  };
  /**
   * An application's picks: the closed questions on its page that the resume in use answers,
   * picked on their AI in one request a page, logged against it.
   */
  const picksFor = (item: QueueItem) => {
    const application = applicationAt(item.address, item.title);
    return runPicks({
      profile: () => profileInUse(sources),
      job: item.title,
      run: (task, stop) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          log: usage,
          ...(application === undefined ? {} : { application }),
          signal: AbortSignal.any([
            AbortSignal.timeout(WRITING_TAKES_AT_MOST),
            ...(stop === undefined ? [] : [stop]),
          ]),
        }),
    });
  };
  /**
   * An application's jobs like the role, for years in the kind of role: the resume's jobs their AI
   * names as that kind of work, asked once a run, logged against it.
   */
  const jobsLikeFor = (
    item: QueueItem,
    companyAt: (address: string) => Promise<{ name?: string } | undefined>,
  ) => {
    const application = applicationAt(item.address, item.title);
    return runJobsLike({
      profile: () => profileInUse(sources),
      job: item.title,
      company: async () => (await companyAt(item.address))?.name,
      run: (task, stop) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          log: usage,
          ...(application === undefined ? {} : { application }),
          signal: AbortSignal.any([
            AbortSignal.timeout(WRITING_TAKES_AT_MOST),
            ...(stop === undefined ? [] : [stop]),
          ]),
        }),
    });
  };
  /**
   * What an application's run stops for: what the step before the start would have asked of a
   * question it never read, from what they've told fillfree now and the form the step read.
   */
  const asksFor = (item: QueueItem) =>
    runAsks({
      item,
      told: async () => ({
        entries: await sources.bank.list(),
        notAsked: await settings.get('notAskedKinds'),
      }),
      profile: () => profileInUse(sources),
      read: () => {
        const posting = postingAt(item.address);
        return posting === undefined ? Promise.resolve(undefined) : questionsOf(posting);
      },
      keepCapture: () => queue.learned(item.id, { captureAsked: true }),
    });
  return (item, tabId) => {
    // Its job's posting and company, read as the side panel reads them: the company from the job
    // the queue took it from, where it did, as the tracker keeps no record of it till its run.
    const reads = jobReads({
      recordAt: (address) =>
        address === item.address && item.jobId !== undefined
          ? Promise.resolve({ jobId: item.jobId })
          : records.at(address),
      jobAt: (jobId) => jobs.get(jobId),
      read: readPosting,
    });
    return agentServices({
      tabId,
      title: item.title,
      ...(item.jobId === undefined ? {} : { jobId: item.jobId }),
      connections,
      build: (connection) => providerFor(connection, working),
      answers: () => answersFor(item),
      mayUse: access.has,
      ring: () => undefined,
      keepRecord: (input) => records.keep(input),
      companyAt: reads.companyAt,
      answeredAt: async (address) => (await records.at(address))?.answers,
      drafts: draftsFor(item),
      picks: picksFor(item),
      jobsLike: jobsLikeFor(item, reads.companyAt),
      asks: asksFor(item),
      log: usage,
      startsAt: item.address,
      policy: () => agentPolicy(settings, records),
      whereIs,
      // Held where an employer asks for no AI till they choose their AI at the company (SPEC 2.4).
      noAi: {
        asked: reads.noAiAskedAt,
        companyAt: reads.companyAt,
        chosenAt: (company) => noAiChoiceAt(settings, company),
        // Their AI, chosen on its row for this application alone, as where its company isn't known.
        chosenHere: () => (item.aiAllowed === true ? 'their-ai' : undefined),
      },
    });
  };
}
