import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { InUiLanguage } from '../../ui/InUiLanguage';
import { reportsKept } from '../../totals/send';
import { totalsSwitch } from '../../totals/switch';
import { CountedIn } from '../../totals/shown';
import { Totals } from '../../totals/totals';
import { browser } from 'wxt/browser';
import { browserLanguageModel, readyOnDevice } from '../../ai/adapters/chrome-ai';
import { changeKey } from '../../ai/change-key';
import { changeModel, modelsFor, type OfferedModel } from '../../ai/change-model';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { FREE_CONNECTION_ID, keyName, type Connection } from '../../ai/connection';
import { Connections, forWork, providerFor, testConnection } from '../../ai/connections';
import { connectionRemover } from '../../ai/remove-connection';
import { freeRequestsToday } from '../../ai/models';
import { askingFirst } from '../../ai/sites';
import { UsageLog } from '../../ai/usage-log';
import type { Task } from '../../ai/run-task';
import { RETRYABLE } from '../../ai/retry';
import { runOnYourAi, yourAis } from '../../ai/your-ai';
import { heardIn } from '../../questions/clauses';
import { hearStory } from '../../questions/facts';
import { storiesIn } from '../../questions/passages';
import { withThemes } from '../../questions/themes';
import { aiIsHereIn } from '../../app/ai-is-here';
import { clearableIn } from '../../app/clearable';
import { ClearableHere } from '../../errors/MakeRoom';
import { chatGptSignIn } from '../../app/ai-sign-in/chatgpt';
import { openRouterSignIn } from '../../app/ai-sign-in/openrouter';
import { edited } from '../../app/stories/edited';
import { mergeInto } from '../../app/stories/merged';
import { nameOf } from '../../app/stories/story-rows';
import { jobReads } from '../../app/job-reads';
import { FinishSetup } from '../../app/onboarding/FinishSetup';
import { howAnswered } from '../../app/onboarding/answer-once-questions';
import {
  DOCUMENTS_RESUME_VISIT,
  FROM_SETTINGS,
  profilesShowing,
  resumeVisit,
  shownFirst,
} from '../../app/onboarding/steps';
import { logger } from '../../lib/logger';
import { openPanel, panels } from '../../lib/panels';
import { saveFile } from '../../lib/save-file';
import { documentFaces } from '../../app/documents/document-faces';
import { allowanceToday } from '../../app/applications/allowance-today';
import { queueActions } from '../../app/applications/queue-actions';
import { queueControl } from '../../app/applications/queue-control';
import { BoardNews } from '../../background/board';
import { FeedNews } from '../../background/feed';
import { QueueNews, queueSession } from '../../background/queue';
import { createClient } from '../../messaging/protocol';
import { runtimeTransport } from '../../messaging/transports';
import { applicationView } from '../../app/applications/application-view';
import { interviewsView } from '../../app/applications/interviews-view';
import { interviewsRead } from '../../app/interviews/interviews-read';
import { readAsItOpens } from '../../app/interviews/read-as-it-opens';
import { lookingOnSites, postingPeople } from '../../app/applications/people-reads';
import { writingToThem } from '../../app/applications/writing-to-them';
import { applicationsCsv } from '../../app/applications/applications-csv';
import { boardView } from '../../app/applications/board-view';
import { queueView } from '../../app/applications/queue-view';
import { live } from '../../app/live';
import { keepOpened, sessionOpenedTabs, type OpenedFor } from '../../app/opened-for';
import { CompanyLogosFrom, hostedLogos } from '../../app/company-logos';
import { PanelBeside } from '../../app/panel-beside';
import { newJobs } from '../../app/new-jobs';
import { keepVisits } from '../../app/visits';
import { waitingView } from '../../app/waiting';
import { railAsk } from '../../asks/rail-ask';
import { letters } from '../../app/documents/letters';
import { tailorings } from '../../app/documents/tailorings';
import { closerReads } from '../../app/feed/closer-reads';
import { listAsLeft } from '../../app/feed/as-left';
import { placesInUse, placesSeen, theirCountries } from '../../app/feed/board-for';
import { jobBoard } from '../../app/feed/job-board';
import { employerLookUp } from '../../app/feed/look-for';
import { fitKeeper, type PostingsOf } from '../../app/feed/fit-scores';
import { jobsInWorker } from '../../app/feed/jobs-worker';
import { employerAt } from '../../feed/add-employer';
import { removeSearch, restoreSearch, saveSearch } from '../../jobs/saved-searches';
import { pagesFor } from '../../app/pages';
import { standingOf } from '../../app/settings/standing';
import { startupJobsKey } from '../../app/settings/startup-jobs-key';
import { Shell } from '../../app/Shell';
import { ThemeProvider } from '../../app/theme';
import { comingNow } from '../../job-board/coming';
import { STARTUP_JOBS_KEY } from '../../job-board/startup-jobs';
import { SecretStore } from '../../secrets/secret-store';
import { applicationFor, whereToApply } from '../../jobs/employer-page';
import { foundOnBoard } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { countryOfProfile } from '../../jobs/other-boards';
import { postingHooks } from '../../research/hooks';
import { keepNoAiChoice } from '../../companies/no-ai-choice';
import { calendars } from '../../calendars/calendars';
import { finding } from '../../calendars/find';
import { InterviewsByHand, isByHand } from '../../calendars/interviews-by-hand';
import { KeptInterviews } from '../../calendars/kept-interviews';
import { createSiteAccess } from '../../permissions/access';
import { askForEverySite, isInEverySite } from '../../permissions/every-site';
import { sitesInUse } from '../../permissions/sites-in-use';
import { browserMicrophone } from '../../speech/microphone';
import { QueueRepository } from '../../queue/queue-repository';
import { heardOn } from '../../questions/heard';
import { answersWithKept } from '../../app/answers';
import { startQuestions } from '../../app/applications/start-questions';
import type { BankEntry } from '../../bank/entry';
import { categoryOf } from '../../bank/kept';
import { BankRepository } from '../../bank/repository';
import { settle } from '../../bank/settle';
import { postingAt } from '../../boards/posting';
import { questionsOf } from '../../boards/questions';
import { whereIsJob } from '../../boards/where';
import { KeptReads } from '../../jobs/fit/kept-reads';
import { KeptTailorings } from '../../tailoring/kept-tailorings';
import { KeptLetters } from '../../letters/kept-letters';
import { lettersIn } from '../../letters/letter-change';
import type { Profile } from '../../profiles/profile';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import { browserOf } from '../../report/report';
import { exportData, importData } from '../../storage/backup';
import { deleteAllData, standardWipeSteps } from '../../storage/delete-all';
import { getDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { deleteApplication, putBackApplication } from '../../tracker/delete-application';
import { RecordsRepository } from '../../tracker/records-repository';
import { savedFor } from '../../tracker/saved-job';
import { ChangesRepository } from '../../writing/changes-repository';
import { fromOpenEntries } from '../../writing/draft-change';
import { voiceFor, voiceLines, withChoice } from '../../writing/voice';
import { applyTheme, resolveTheme } from '../../ui/theme';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import '../../ui/between-pages.css';
import { profileInUse } from '../../app/answers';
import {
  doubtsOn,
  fixProfile,
  profileNames,
  putInUse,
  renameProfile,
  deleteProfile,
  undeleteProfile,
  lookingFor,
  makeProfile,
  readInUse,
  readProfile,
  removeFromProfile,
  restoreToProfile,
} from '../../app/profile/changes';
import { settledBy } from '../../app/panel/one-tap';
import { tapEntry } from '../../app/panel/tap-facts';
import { namedOn } from '../../writing/people';
import { AiIsHere } from '../../ui/components/Offline';

/**
 * The longest their AI may take to hear a story on the Stories page: past it, the check offers
 * their own clauses instead, as the side panel's card goes on without its check.
 */
const HEARING_TAKES_AT_MOST = 20_000;

/**
 * The longest their AI may take to find the stories in something pasted, a longer read than a
 * story: past it, fillfree finds them in code instead.
 */
const FINDING_TAKES_AT_MOST = 30_000;

/**
 * The longest their AI may take to read a job against the profile, retries and all: past it, the
 * read says it failed and offers to try again.
 */
const READING_TAKES_AT_MOST = 60_000;

/**
 * The longest their AI may take to tailor a resume to a job, retries and all: it writes about
 * twice what a read does. Past it, the tailoring says it failed and offers to try again.
 */
const TAILORING_TAKES_AT_MOST = 120_000;

/**
 * The longest their AI may take to write a cover letter, retries and all: it writes about what a
 * tailoring does, and its tell-tales are rewritten after. Past it, the letter says it failed.
 */
const LETTER_TAKES_AT_MOST = 120_000;

/**
 * The longest their AI may take to write a note to someone on an application, retries and all: a
 * fifth of a letter's words, its tell-tales rewritten after. Past it, the note says it failed.
 */
const NOTE_TAKES_AT_MOST = 60_000;

/** Where the day of a backup just restored waits, across the reload that follows it. */
const RESTORED = 'fillfree:restored';

/**
 * The dashboard. The theme is read and applied before the first paint, so a dark choice never
 * flashes light; then ThemeProvider keeps it, follows the system and saves changes.
 */
async function start() {
  const settings = new SettingsRepository(getDb());
  const theme = await settings.get('theme').catch(() => 'system' as const);
  applyTheme(
    document.documentElement,
    resolveTheme(theme, matchMedia('(prefers-color-scheme: dark)').matches),
  );
  // A backup restored on the visit before this one, said once: on the settings page it comes
  // back to, and no longer once the person has gone to another page, as settings
  // is shown afresh each time they come back to it.
  let restoredFrom = sessionStorage.getItem(RESTORED) ?? undefined;
  sessionStorage.removeItem(RESTORED);
  addEventListener(
    'hashchange',
    () => {
      restoredFrom = undefined;
    },
    { once: true },
  );
  const secrets = new SecretStore();
  /** Has the background get what's wanted of the job board and isn't here: whether all of it came. */
  const askForBoard = async (only?: 'counts') =>
    (await createClient(BoardNews, runtimeTransport)('boardWanted', only ? { only } : {})).came;
  const deps = { secrets, chatgpt: chatGptAccount(), languageModel: browserLanguageModel() };
  const connections = new Connections(settings, secrets);
  const usage = new UsageLog(getDb());
  // For work their AI does here (hearing a story), not for connecting or testing it.
  const working = forWork(deps, connections);
  // Asked from the press, each time: with access already there the browser says yes unseen, and
  // with it taken away in the browser's settings it asks again (SPEC 2.7).
  const asking = <Rest extends unknown[], Result>(
    run: (connection: Connection, ...rest: Rest) => Promise<Result>,
  ) => askingFirst(browser.permissions, run);
  const jobs = new JobsRepository(getDb());
  const fresh = newJobs(settings, jobs);
  // This visit, kept by the day, and when what came since is counted from (DESIGN 7, "What
  // changed since the last visit, on Jobs").
  const visit = keepVisits(settings, document);
  const waiting = waitingView(new RecordsRepository(getDb()), new KeptInterviews(getDb()));
  const ask = railAsk({ settings, records: new RecordsRepository(getDb()) });
  const queue = new QueueRepository(getDb());
  // Each job's posting, read from its board once while the page is open, for a why card's hooks
  // on the queue's step, as the side panel reads it.
  const { postingFor } = jobReads({
    recordAt: (address) => new RecordsRepository(getDb()).at(address),
    jobAt: (jobId) => jobs.get(jobId),
  });
  const bank = new BankRepository(getDb());
  // The drafts they changed (DESIGN 6, "Their changes teach it"), kept apart from the bank.
  const changed = new ChangesRepository(getDb());
  // The questions a queue asks before it starts, planned with what its runs fill with: the
  // kept answers too, and where each job is posted, from its board.
  const asks = startQuestions({
    formOf: (address) => {
      const posting = postingAt(address);
      return posting === undefined ? Promise.resolve(undefined) : questionsOf(posting);
    },
    answers: () => answersWithKept({ settings, profiles: new ProfilesRepository(getDb()), bank }),
    whereIs: (address) => {
      const posting = postingAt(address);
      return posting === undefined ? Promise.resolve(undefined) : whereIsJob(posting);
    },
    saved: () => bank.standingAnswers(),
    heardOf: async ({ jobId }) => {
      const job = jobId === undefined ? undefined : await jobs.get(jobId);
      return job === undefined ? undefined : heardOn(job.source);
    },
    // Their stories and notes, and the kinds they turned off, for what the open questions ask,
    // and whether an AI is connected to hear a story with.
    told: async () => ({
      entries: await bank.list(),
      notAsked: await settings.get('notAskedKinds'),
      canHear: (await connections.connected()).length > 0,
    }),
    // What drew them to a job they saved (SPEC 4.14's why): by the job it was queued from, as
    // the queue's address is where it's applied, which may not be the page it was saved from.
    whyOf: async ({ jobId, address }) => {
      const records = new RecordsRepository(getDb());
      const linked = jobId === undefined ? undefined : await records.forJob(jobId);
      return (linked ?? (await savedFor(getDb(), address)))?.why;
    },
  });
  const control = queueControl(settings, {
    permissions: browser.permissions,
    // WXT's types are Chrome's; Firefox has no power API.
    power: (browser as { power?: unknown }).power,
    tell: () => createClient(QueueNews, runtimeTransport)('queueChanged', {}),
  });
  // Their AI for a task on the Stories page, given at most `takes` milliseconds.
  const yourAi =
    (takes: number) =>
    <T,>(task: Task<T>) =>
      runOnYourAi(task, {
        connections,
        build: (connection) => providerFor(connection, working),
        onDevice: () => readyOnDevice(deps.languageModel),
        log: usage,
        signal: AbortSignal.timeout(takes),
      });
  // Their AIs as a page offers a request (a closer read, a tailoring), and the model each uses.
  const aisNow = () =>
    yourAis(
      connections,
      (connection) => providerFor(connection, working),
      () => readyOnDevice(deps.languageModel),
    );
  const modelsNow = async () =>
    new Map((await connections.list()).map(({ id, model }) => [id, model]));
  // A request offered on a page, run at their press until `signal`. It changes nothing until its
  // answer is kept, so a dropped connection is worth another try too.
  const askedOnAPage = <T,>(task: Task<T>, signal: AbortSignal) =>
    runOnYourAi(task, {
      connections,
      build: (connection) => providerFor(connection, working),
      onDevice: () => readyOnDevice(deps.languageModel),
      log: usage,
      retryOn: [...RETRYABLE, 'network'],
      signal,
    });
  // The profile in use, the one forms get.
  const profileStores = { settings, profiles: new ProfilesRepository(getDb()) };
  const inUse = () => profileInUse(profileStores);
  const fitNow = fitKeeper({ ...profileStores, bank });
  const board = jobBoard(getDb(), settings, {
    ask: askForBoard,
    coming: comingNow(),
    startupJobsKey: () => secrets.get(STARTUP_JOBS_KEY),
    everySite: { isAllowed: () => isInEverySite(), allow: () => askForEverySite() },
  });
  const postings: PostingsOf = (ids) => getDb().postings.bulkGet([...ids]);
  // Each job's resume, tailored to it: one for both pages, so a request a job's detail starts is
  // the one its Documents page follows.
  const resumesForJobs = tailorings({
    inUse,
    profile: async (profileId) => (await readProfile(profileStores, profileId))?.profile,
    profiles: () => profileStores.profiles.list(),
    entries: () => getDb().bank.toArray(),
    job: (jobId) => getDb().jobs.get(jobId),
    posting: (jobId) => getDb().postings.get(jobId),
    ais: aisNow,
    models: modelsNow,
    ask: askedOnAPage,
    takesAtMost: TAILORING_TAKES_AT_MOST,
    kept: new KeptTailorings(getDb()),
  });
  // How they write under a profile, as a letter's or a note's request says it.
  const voiceOf = async (profile: Profile, entries: readonly BankEntry[]) => {
    const [under, chosen] = await Promise.all([
      changed.under(profile.id),
      settings.get('voiceChosen'),
    ]);
    const theirs = fromOpenEntries(under, entries).map(({ filled }) => filled);
    return voiceLines(voiceFor(profile, entries, theirs), chosen);
  };
  // Each job's cover letter: written with how they write under the profile and their last two
  // letters, and what they make of each kept to teach the next.
  const lettersForJobs = letters({
    inUse,
    profile: async (profileId) => (await readProfile(profileStores, profileId))?.profile,
    profiles: () => profileStores.profiles.list(),
    entries: () => getDb().bank.toArray(),
    job: (jobId) => getDb().jobs.get(jobId),
    posting: (jobId) => getDb().postings.get(jobId),
    voice: voiceOf,
    changes: async (profileId) => {
      const [under, entries] = await Promise.all([
        changed.under(profileId),
        getDb().bank.toArray(),
      ]);
      return lettersIn(fromOpenEntries(under, entries));
    },
    learn: (jobId, profileId, change) => changed.keepLetter(jobId, profileId, change),
    ais: aisNow,
    models: modelsNow,
    ask: askedOnAPage,
    takesAtMost: LETTER_TAKES_AT_MOST,
    kept: new KeptLetters(getDb()),
  });
  // Each typeface resumes are set in, read the first time the Documents page asks for it.
  const typefaceFaces = documentFaces();
  // The section the dashboard was opened for, where its address names one.
  const focus = new URLSearchParams(location.search).get('focus');
  // Added and removed in Settings, and read as the Interviews page opens.
  const calendarsHere = calendars({
    settings,
    secrets,
    permissions: browser.permissions,
    fetch: (url, init) => fetch(url, init),
    found: finding({
      records: new RecordsRepository(getDb()),
      profiles: new ProfilesRepository(getDb()),
      kept: new KeptInterviews(getDb()),
      now: Date.now,
    }),
    now: Date.now,
    newId: () => crypto.randomUUID(),
  });
  const pages = pagesFor({
    queue: queueView(queue, jobs, new RecordsRepository(getDb())),
    board: boardView(new RecordsRepository(getDb()), jobs, { kept: new KeptInterviews(getDb()) }),
    application: applicationView(new RecordsRepository(getDb()), jobs),
    interviews: interviewsView(new KeptInterviews(getDb())),
    allInterviews: () =>
      interviewsRead({
        kept: new KeptInterviews(getDb()),
        records: new RecordsRepository(getDb()),
        jobs,
        calendars: () => settings.get('calendars'),
      }),
    readCalendars: readAsItOpens(calendarsHere),
    interviewChanges: new KeptInterviews(getDb()),
    interviewsByHand: new InterviewsByHand(getDb()),
    boardMoves: new RecordsRepository(getDb()),
    applicationChanges: new RecordsRepository(getDb()),
    // The stories kept, newest first, read again as more are kept (in the side panel too).
    stories: live<readonly BankEntry[] | 'unread' | undefined>(
      () => bank.onShelf('stories'),
      undefined,
      { failed: { value: 'unread' } },
    ),
    // The profile in use, changed as setup's "check your profile" changes it.
    profile: {
      read: () => readInUse(profileStores),
      list: () => profileNames(profileStores),
      open: (profileId) => readProfile(profileStores, profileId),
      putInUse: (profileId) => putInUse(profileStores, profileId),
      rename: (profileId, name) => renameProfile(profileStores, profileId, name),
      deleteProfile: (profileId) => deleteProfile(profileStores, profileId),
      putBack: (taken) => undeleteProfile(profileStores, taken),
      lookingFor: (profileId) => lookingFor({ bank }, profileId),
      make: (made) => makeProfile(profileStores, made),
      fix: async (profileId, field, values) => {
        const { profile, summary } = await fixProfile(profileStores, profileId, field, values);
        return { profile, unsure: doubtsOn(summary, profileId) };
      },
      remove: (profileId, field) => removeFromProfile(profileStores, profileId, field),
      restore: (profileId, removed) => restoreToProfile(profileStores, profileId, removed),
      addResume: (profileId) => {
        location.assign(browser.runtime.getURL(resumeVisit(profileId)));
      },
      // Back from setup's "check your profile" for a profile of its own, that one.
      showFirst: shownFirst(location.search),
    },
    // The profile in use as a resume, set in Inter, and its PDF saved as a download.
    documents: {
      read: async () => (await readInUse(profileStores))?.profile ?? null,
      list: () => profileNames(profileStores),
      open: async (profileId) => (await readProfile(profileStores, profileId))?.profile ?? null,
      faces: typefaceFaces,
      chosenTemplate: () => settings.get('resumeTemplate'),
      keepTemplate: (template) => settings.set('resumeTemplate', template),
      save: saveFile,
      addResume: () => {
        location.assign(browser.runtime.getURL(DOCUMENTS_RESUME_VISIT));
      },
      // Profiles reads the profile to show first from the address, as it opens.
      openProfile: (profileId) => {
        location.assign(browser.runtime.getURL(profilesShowing(profileId)));
      },
      job: (jobId) => getDb().jobs.get(jobId),
      posting: (jobId) => getDb().postings.get(jobId),
      tailorings: resumesForJobs,
      letters: lettersForJobs,
      storyNames: async () =>
        new Map((await bank.onShelf('stories')).map((story) => [story.id, nameOf(story)])),
    },
    // Stocking up (SPEC 4.14): the resume in use, as forms are filled from; the stories in
    // something pasted and what's heard in a story, by their AI where there's one, else in code;
    // and keeping it.
    stocking: {
      profile: inUse,
      find: (text) => storiesIn(text, yourAi(FINDING_TAKES_AT_MOST)),
      // What the profile in use names isn't a person (SPEC 4.14): "Harbour Ferries asked me" stays.
      hear: (words) =>
        heardIn(words, async (told) =>
          hearStory(told, yourAi(HEARING_TAKES_AT_MOST), { known: namedOn(await inUse()) }),
        ),
      keep: (story) => bank.keepStory(story),
    },
    // What names the applications a story was used in: the tracker's record of each, and its job.
    applications: {
      record: (id) => new RecordsRepository(getDb()).get(id),
      job: (id) => jobs.get(id),
    },
    // What the person changes in a story on the Stories page.
    storyChanges: {
      themes: async (id, themes) => {
        await bank.update(id, (story) => ({
          ...story,
          questionKinds: withThemes(story.questionKinds, themes),
        }));
      },
      private: async (id, on) => {
        await bank.update(id, (story) => ({ ...story, private: on }));
      },
      people: async (id, people) => {
        await bank.update(id, (story) => ({ ...story, people: [...people] }));
      },
      exactFigures: async (id, on) => {
        await bank.update(id, (story) => ({ ...story, exactFigures: on }));
      },
      edit: async (id, edit) => {
        await bank.update(id, (story) => ({ ...story, ...edited(story, edit) }));
      },
      delete: (id) => bank.delete(id),
      merge: (keptId, otherId, answers) =>
        bank.merge(keptId, otherId, (kept, other) => mergeInto(kept, other, answers)),
      restore: (...stories) => bank.restore(...stories),
    },
    weeklyGoal: {
      read: () => settings.get('weeklyGoal'),
      keep: (goal) => settings.set('weeklyGoal', goal),
    },
    adding: {
      add: (byHand) => new RecordsRepository(getDb()).addByHand(byHand),
      undo: (id) => new RecordsRepository(getDb()).delete(id),
    },
    deleting: {
      delete: (id) => deleteApplication(getDb(), id),
      putBack: (deleted) => putBackApplication(getDb(), deleted),
    },
    applicationsCsv: () => applicationsCsv(new RecordsRepository(getDb()), jobs),
    // Who an application's posting names to reach, read once a visit (DESIGN 7).
    postingPeople: postingPeople({ postingFor }),
    // People on a company's own site, at the press, the browser asked for the site first.
    sitePeople: lookingOnSites({ access: createSiteAccess() }),
    // A note to someone on an application, each request logged against the application.
    writingToThem: writingToThem({
      records: new RecordsRepository(getDb()),
      inUse,
      profile: async (profileId) => (await readProfile(profileStores, profileId))?.profile,
      profiles: () => profileStores.profiles.list(),
      entries: () => getDb().bank.toArray(),
      job: (jobId) => getDb().jobs.get(jobId),
      posting: (jobId) => getDb().postings.get(jobId),
      postingAt: postingFor,
      voice: voiceOf,
      ais: aisNow,
      models: modelsNow,
      ask: (task, signal, application) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          retryOn: [...RETRYABLE, 'network'],
          signal,
          ...(application === undefined ? {} : { application }),
        }),
      takesAtMost: NOTE_TAKES_AT_MOST,
    }),
    importing: {
      kept: () => new RecordsRepository(getDb()).keptAlready(),
      add: (applications) => new RecordsRepository(getDb()).importAll(applications),
      undo: (ids) => new RecordsRepository(getDb()).deleteAll(ids),
    },
    // What's left of today's free allowance beside the queue's Start: OpenRouter's own record of
    // its free requests, asked with the free connection's key, and fillfree's count for the rest.
    queueAllowance: () =>
      allowanceToday({
        connections,
        usage,
        freeRequests: async () =>
          freeRequestsToday({ apiKey: await secrets.get(keyName(FREE_CONNECTION_ID)) }),
      }),
    queueAsking: {
      asks,
      save: (standing) => bank.saveStanding(standing),
      keep: ({ question, topic, words }) =>
        bank.keepAnswer({ question, category: categoryOf(topic), words }),
      // A piece's tap, kept on its entry as the side panel keeps one, with the places picked from
      // the profile in use, as the step asked from it.
      settle: async ({ missing }, answer) => {
        const kept = settledBy(missing, answer, await inUse());
        if (kept === undefined) throw new Error('That answer isn’t one of the choices.');
        return bank.update(kept.entryId, (entry) => settle(entry, kept.settled));
      },
      // A story card's story, kept as the side panel keeps one; heard on their AI for its check,
      // with who's in it as they said; a tap card's answer on its kind's shelf, as the side panel
      // keeps one; and a kind turned off, as from any capture card.
      telling: {
        keep: (story, id) => bank.keepStory(story, id),
        shelve: (given) => bank.create(tapEntry(given)),
        // A why, for its application alone; and its posting's own hooks, read in code.
        answerFor: (id, answer) => queue.answer(id, answer),
        hooksAt: async (address) => {
          const posting = await postingFor(address);
          return posting === undefined ? [] : postingHooks(posting.parts, posting.company);
        },
        hear: async (words, told) =>
          hearStory(words, yourAi(HEARING_TAKES_AT_MOST), {
            known: namedOn(await inUse()),
            told,
          }),
        turnOff: (kind) =>
          settings.update('notAskedKinds', (kinds) =>
            kinds.includes(kind) ? kinds : [...kinds, kind],
          ),
      },
    },
    queueActions: queueActions(
      queue,
      queueSession(browser.storage.session),
      {
        windowOf: (tabId) =>
          browser.tabs.get(tabId).then(
            (tab) => tab.windowId,
            () => undefined,
          ),
        // The person's own press: their window comes forward, its tab showing, the panel beside it.
        // Not in Firefox: it opens its sidebar only while a press is handled, which finding the tab
        // outlasts, and only in the window that was pressed in.
        show: async ({ windowId, tabId }) => {
          if (panels.sidePanel) openPanel(tabId, 'Go to it');
          await browser.tabs.update(tabId, { active: true });
          await browser.windows.update(windowId, { focused: true });
        },
        close: (tabId) => browser.tabs.remove(tabId),
      },
      control.resume,
      createSiteAccess().request,
      // Kept by company as the side panel keeps it, so its next application follows (SPEC 2.4).
      (company, choice) => keepNoAiChoice(settings, company, choice),
      // What they sent is kept as sent by them, for "what you told them" (SPEC 2.4).
      (address) => new RecordsRepository(getDb()).sentByThem(address),
    ),
    queueControl: control,
    connections,
    test: asking((connection, signal: AbortSignal) =>
      providerFor(connection, deps).then((provider) => testConnection(provider, signal)),
    ),
    remove: connectionRemover(connections, deps.chatgpt),
    modelChange: {
      models: asking((connection) => modelsFor(connection, deps)),
      change: asking((connection, model: OfferedModel, signal: AbortSignal) =>
        changeModel(connection, model, { connections, deps, signal }),
      ),
    },
    keyChange: {
      changeKey: asking((connection, key: string | undefined, signal: AbortSignal) =>
        changeKey(connection, key, { connections, deps, signal }),
      ),
    },
    signInTo: ({ kind }) => (kind === 'chatgpt' ? chatGptSignIn() : openRouterSignIn()),
    connectAi: () => {
      location.assign(browser.runtime.getURL(`/onboarding.html?${FROM_SETTINGS}#/ai`));
    },
    usage,
    data: {
      backUp: () => exportData(getDb()),
      restore: async (backup) => {
        await importData(getDb(), backup);
        // Every page reads what's kept afresh by loading again; this is left to say what happened.
        sessionStorage.setItem(RESTORED, backup.exportedAt);
        location.reload();
      },
      restored: () => restoredFrom,
      // Everything, keys and sign-ins first (SPEC 2.5); then the background's queue looks again
      // and finds itself off, so nothing it had under way goes on.
      wipe: async () => {
        const result = await deleteAllData(
          standardWipeSteps(getDb(), secrets, createSiteAccess(), deps.chatgpt),
        );
        await createClient(QueueNews, runtimeTransport)('queueChanged', {}).catch(() => undefined);
        return result;
      },
      startOver: () => {
        location.assign(browser.runtime.getURL('/onboarding.html'));
      },
    },
    sites: sitesInUse(),
    microphone: browserMicrophone(),
    standing: standingOf({ connections, settings, totals: totalsSwitch(getDb()) }),
    ...(focus === 'microphone' || focus === 'next-steps' ? { opensAt: focus } : {}),
    version: browser.runtime.getManifest().version,
    browser: browserOf(navigator.userAgent),
    employers: {
      read: () => settings.get('feedEmployers'),
      // The feed reads one just added now, not at its next turn, with nobody waiting on it here.
      keep: async (list) => {
        await settings.set('feedEmployers', [...list]);
        createClient(FeedNews, runtimeTransport)('employersChanged', {}).catch((error: unknown) => {
          logger.warn('Settings: the feed wasn’t told its employers changed', error);
        });
      },
      employerAt: (address) => employerAt(address),
    },
    startupJobs: startupJobsKey({
      ...{ db: getDb(), secrets, ask: askForBoard },
      places: () => placesInUse(getDb(), settings),
    }),
    feed: {
      read: jobsInWorker(browser.runtime.getURL('/job-list.js')),
      asLeft: listAsLeft({
        ...{ db: getDb(), places: () => placesSeen(settings) },
        theirs: () => theirCountries(inUse, settings),
        version: browser.runtime.getManifest().version,
      }),
      jobBoard: board,
      seenAt: () => settings.get('feedSeenAt'),
      fresh,
      cameSince: async () => {
        const since = await visit;
        if (since === undefined) return undefined;
        const [sent, interviews] = await Promise.all([
          new RecordsRepository(getDb()).sentByAgentSince(since),
          new KeptInterviews(getDb()).all(),
        ]);
        const met = interviews.filter(
          (interview) => interview.foundAt > since && !isByHand(interview),
        ).length;
        return { since, sent, interviews: met };
      },
      lookUp: async (job) => jobs.applyAt(job.id, await applicationFor(job)),
      lookFor: employerLookUp({ db: getDb(), settings }),
      allowSite: createSiteAccess().requestDomain,
      queued: live(
        async () =>
          new Map(
            (await queue.all()).flatMap(({ jobId, state }) =>
              jobId === undefined ? [] : [[jobId, state] as const],
            ),
          ),
        new Map(),
      ),
      queueing: {
        add: async (job) => {
          const address = whereToApply(job);
          if (address === undefined)
            throw new Error('This job’s application page isn’t known yet.');
          // The queue looks its job up as it's applied to, so one on the job board is kept first.
          const { id } = foundOnBoard(job) ? await jobs.keepFromBoard(job) : job;
          const [item] = await queue.add([{ jobId: id, address, title: job.title }]);
          if (item === undefined) throw new Error('The queue kept nothing.');
          return item;
        },
        takeOut: ({ id }) => queue.takeOut(id),
      },
      fitAgainst: () => fitNow(new Date()),
      homeCountry: async () => {
        const profile = await inUse();
        return profile && countryOfProfile(profile);
      },
      resumeVisit: browser.runtime.getURL(resumeVisit()),
      postings,
      reads: closerReads({
        profile: inUse,
        posting: (jobId) => getDb().postings.get(jobId),
        ais: aisNow,
        models: modelsNow,
        ask: askedOnAPage,
        takesAtMost: READING_TAKES_AT_MOST,
        kept: new KeptReads(getDb()),
      }),
      tailorings: resumesForJobs,
      letters: lettersForJobs,
      searches: {
        saved: live(() => settings.get('savedSearches'), []),
        save: (name, search) => saveSearch(settings, name, search),
        remove: (id) => removeSearch(settings, id),
        restore: (search, at) => restoreSearch(settings, search, at),
      },
    },
    // "Answer once"'s questions, opened from settings, and how many are answered or left.
    savedAnswers: {
      standing: async () => {
        const [saved, later, workIn] = await Promise.all([
          bank.standingAnswers(),
          settings.get('answersAskLater'),
          settings.get('workIn'),
        ]);
        return howAnswered({ saved, later, workIn });
      },
      address: browser.runtime.getURL(`/onboarding.html?${FROM_SETTINGS}#/answers`),
    },
    reminders: {
      read: () => settings.get('remindersOn'),
      keep: (on) => settings.set('remindersOn', on),
    },
    // The anonymous daily totals (SPEC 2.9): fillfree's setting in Chrome and Edge, and Firefox's
    // permission in Firefox.
    totals: { ...totalsSwitch(getDb()), sent: () => reportsKept(getDb(), Date.now()) },
    calendars: calendarsHere,
    notAsked: {
      read: () => settings.get('notAskedKinds'),
      askAgain: (kind) =>
        settings.update('notAskedKinds', (kinds) => kinds.filter((each) => each !== kind)),
    },
    // How fillfree writes as them (SPEC 4.14): their writing under the resume in use, as the side
    // panel measures it for a draft (what they made of drafts they changed too), with what they
    // chose over it, the polish setting, and the drafts they changed to forget.
    voice: {
      read: async () => {
        const [profile, entries, chosen, polish, changes] = await Promise.all([
          inUse(),
          bank.list(),
          settings.get('voiceChosen'),
          settings.get('writingPolish'),
          changed.list(),
        ]);
        const theirs = fromOpenEntries(
          changes.filter(({ profileId }) => profileId === (profile?.id ?? null)),
          entries,
        );
        return {
          voice: voiceFor(
            profile,
            entries,
            theirs.map(({ filled }) => filled),
          ),
          chosen,
          polish,
          changed: changes.length,
        };
      },
      forget: () => changed.forget(),
      putBack: (changes) => changed.putBack(changes),
      choose: (trait, value) =>
        settings.update('voiceChosen', (chosen) => withChoice(chosen, trait, value)),
      setPolish: (polish) => settings.set('writingPolish', polish),
    },
    agent: {
      read: async () => {
        const [mode, dailyCap, atOnce] = await Promise.all([
          settings.get('agentMode'),
          settings.get('agentDailyCap'),
          settings.get('queueAtOnce'),
        ]);
        return { mode, dailyCap, atOnce };
      },
      chooseMode: (mode) => settings.set('agentMode', mode),
      setDailyCap: (cap) => settings.set('agentDailyCap', cap),
      setAtOnce: (atOnce) => settings.set('queueAtOnce', atOnce),
    },
  });
  // This tab, asked for as the page opens: a press can't wait for it (`panel-beside.ts`).
  let here: number | undefined;
  void browser.tabs.getCurrent().then((tab) => {
    here = tab?.id;
  });
  const opening = keepOpened(sessionOpenedTabs(), browser.tabs.onCreated);
  const panelBeside = (job: OpenedFor) => {
    if (here === undefined) return;
    openPanel(here, 'Apply');
    opening(here, job);
  };
  // The errors shown here, in the day's totals (SPEC 2.9).
  const totals = new Totals(getDb());
  const logos = hostedLogos(fetch);
  const aiIsHere = aiIsHereIn(settings);
  const root = document.getElementById('root');
  if (root) {
    createRoot(root).render(
      <StrictMode>
        <InUiLanguage>
          <ThemeProvider initial={theme} settings={settings}>
            <CountedIn.Provider value={totals}>
              <AiIsHere.Provider value={aiIsHere}>
                <ClearableHere.Provider value={clearableIn(getDb())}>
                  <PanelBeside.Provider value={panelBeside}>
                    <CompanyLogosFrom.Provider value={logos}>
                      <Shell
                        pages={pages}
                        notice={(empty) => <FinishSetup settings={settings} line={!empty} />}
                        waiting={waiting}
                        ask={ask}
                      />
                    </CompanyLogosFrom.Provider>
                  </PanelBeside.Provider>
                </ClearableHere.Provider>
              </AiIsHere.Provider>
            </CountedIn.Provider>
          </ThemeProvider>
        </InUiLanguage>
      </StrictMode>,
    );
  }
}

void start();
