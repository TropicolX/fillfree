import { browser } from 'wxt/browser';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { InUiLanguage } from '../../ui/InUiLanguage';
import { aiIsHereIn } from '../../app/ai-is-here';
import { clearableIn } from '../../app/clearable';
import { fitInUse } from '../../app/feed/fit-scores';
import { jobReads } from '../../app/job-reads';
import { fitHere, fitOfKept } from '../../app/panel/fit-here';
import { letterHere } from '../../app/panel/letter-here';
import { agentUseIn, formUseIn, linkedInUseIn } from '../../app/panel/linkedin-use';
import type { TemplateId } from '../../documents/template-ids';
import { KeptLetters } from '../../letters/kept-letters';
import { answersOf, answersWithKept, profileInUse } from '../../app/answers';
import { sessionOpenedTabs } from '../../app/opened-for';
import { askedForIn, suggestFrom } from '../../app/panel/asked-for';
import { FinishSetupInPanel } from '../../app/onboarding/FinishSetup';
import { searchView } from '../../app/panel/search-glance';
import { newJobFits } from '../../app/panel/new-job-fits';
import { keptView } from '../../app/panel/new-jobs';
import { NewJobs } from '../../app/panel/NewJobs';
import { sendsFrom } from '../../app/panel/finish-week';
import { KeptInterviews } from '../../calendars/kept-interviews';
import { addressOf } from '../../app/onboarding/steps';
import { settingsAt } from '../../app/router';
import { browserLanguageModel, readyOnDevice } from '../../ai/adapters/chrome-ai';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { Connections, forWork, providerFor } from '../../ai/connections';
import { UsageLog } from '../../ai/usage-log';
import { runOnYourAi, yourAis } from '../../ai/your-ai';
import { momentsFor } from '../../questions/choices/suggested';
import { matchKept } from '../../questions/match-kept';
import { sortQuestion } from '../../questions/sort';
import { viewsFor } from '../../questions/views';
import { waysFor } from '../../questions/ways';
import { followAgent } from '../../app/panel/agent-notice';
import { notifyOfAgent } from '../../background/agent-notices';
import { agentPanel, countWhenPut, holdWhenAsked, lookWhenOver } from '../../app/panel/agent-panel';
import { endAtSubmit } from '../../app/panel/at-the-submit';
import { agentPolicy } from '../../app/panel/agent-policy';
import { agentServices } from '../../app/panel/agent-services';
import { notedOnKeep } from '../../app/panel/noted-uses';
import { createApplication } from '../../app/panel/application';
import { handSentsBeside, sessionHandSents } from '../../app/panel/hand-sent';
import { besideTabs, sessionMenuSaves } from '../../app/panel/menu-saves';
import { addingPeople } from '../../app/panel/adding-people';
import { savingIn } from '../../app/panel/saving';
import { createClient } from '../../messaging/protocol';
import { listen, tabTransport } from '../../messaging/transports';
import { IconNews } from '../../background/icon-press';
import { iconHeard } from '../../app/panel/icon-heard';
import { formToAllowIn, typedInPage } from '../../app/panel/page-script';
import { PageContract } from '../../page/contract';
import { siteService } from '../../app/panel/site-service';
import { tapEntry } from '../../app/panel/tap-facts';
import { webSearchService } from '../../app/panel/web-search-service';
import type { AgentRing } from '../../app/panel/rings';
import { createSiteAccess } from '../../permissions/access';
import { SecretStore } from '../../secrets/secret-store';
import { RecordsRepository } from '../../tracker/records-repository';
import { toldTo } from '../../tracker/told';
import { formIn, lookBeside, ringLine, watchBeside, watchOpened } from '../../app/panel/beside';
import { holdRings } from '../../app/panel/rings';
import { PanelSaid, SidePanel } from '../../app/SidePanel';
import { Boundary } from '../../errors/Boundary';
import { ClearableHere } from '../../errors/MakeRoom';
import { DashboardAddress } from '../../errors/Failure';
import { ThemeProvider } from '../../app/theme';
import { categoryOf } from '../../bank/kept';
import { BankRepository } from '../../bank/repository';
import { settle } from '../../bank/settle';
import { FilesRepository } from '../../files/files-repository';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import { getDb } from '../../storage/db';
import { logger } from '../../lib/logger';
import { ChangesRepository } from '../../writing/changes-repository';
import { SettingsRepository } from '../../storage/settings';
import { fillPace } from '../../ui/components/moment';
import { applyTheme, resolveTheme } from '../../ui/theme';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { postingAt } from '../../boards/posting';
import { keepNoAiChoice, noAiChoiceAt, type NoAiChoice } from '../../companies/no-ai-choice';
import { theirsIn } from '../../companies/applying';
import { JobsRepository } from '../../jobs/jobs-repository';
import { PLACE_AND_PAY_TAKE_AT_MOST } from '../../jobs/place-and-pay';
import { QueueRepository } from '../../queue/queue-repository';
import { CountedIn } from '../../totals/shown';
import { Totals } from '../../totals/totals';
import { hooksFor } from '../../research/ai-hooks';
import { whereIsJob } from '../../boards/where';
import { writeAnswer } from '../../writing/checked';
import { openingsFor } from '../../writing/openings';
import { inTurn } from '../../writing/telling/in-turn';
import { AiIsHere } from '../../ui/components/Offline';

/** How long a capture card waits for the person's AI (to suggest views, say), in ms. */
const HEARING_TAKES_AT_MOST = 20_000;
/**
 * How long each request of the why card's web search waits for their AI, in ms: its searches and
 * the pages they read take longer than a request on a posting, and the card says it's searching.
 */
const SEARCHING_TAKES_AT_MOST = 60_000;
/**
 * How long a story's choices wait for the person's AI, in ms: it's asked for them as the form is
 * read, and they're still of use once the card is up, behind "Something else".
 */
const SUGGESTING_TAKES_AT_MOST = 45_000;

/**
 * How long the draft on a question's card waits for their AI, in ms (DESIGN 6): the card says it's
 * writing meanwhile, and offers their own words after.
 */
const WRITING_TAKES_AT_MOST = 45_000;

/** The side panel (the sidebar in Firefox). Its theme is set before the first paint, as the dashboard's is. */
async function start() {
  const settings = new SettingsRepository(getDb());
  // Where the job at an address is posted, from its board: for the panel's fill and the agent's.
  const whereIs = (address: string) => {
    const posting = postingAt(address);
    return posting === undefined ? Promise.resolve(undefined) : whereIsJob(posting);
  };
  const theme = await settings.get('theme').catch(() => 'system' as const);
  applyTheme(
    document.documentElement,
    resolveTheme(theme, matchMedia('(prefers-color-scheme: dark)').matches),
  );
  const openOnboarding = (address: string) => {
    void browser.tabs.create({ url: browser.runtime.getURL(`/onboarding.html${address}`) });
  };
  // The page beside the panel: read through fillfree's script there, planned with what the person
  // has told fillfree (read afresh at each look, so an answer saved a moment ago counts), and
  // filled a field at a time when they ask.
  const sources = {
    settings,
    profiles: new ProfilesRepository(getDb()),
    bank: new BankRepository(getDb()),
    files: new FilesRepository(getDb()),
  };
  // The person's AIs, for hearing a story here and for the agent below, each request logged.
  const secrets = new SecretStore();
  const deps = { secrets, chatgpt: chatGptAccount(), languageModel: browserLanguageModel() };
  const connections = new Connections(settings, secrets);
  const working = forWork(deps, connections);
  // What an AI is connected with in the panel, its other ways in and its own each in a tab.
  const connecting = {
    ...{ connections, settings },
    openOthers: () => {
      openOnboarding(addressOf('ai'));
    },
    openTheirs: () => {
      void browser.tabs.create({
        url: `${browser.runtime.getURL('/dashboard.html')}${settingsAt('ai')}`,
      });
    },
  };
  const usage = new UsageLog(getDb());
  // The drafts they changed (DESIGN 6, "Their changes teach it"), kept apart from the bank.
  const changed = new ChangesRepository(getDb());
  // The tracker's records (SPEC 4.11): the agent's runs, and each answer filled from a draft.
  const records = new RecordsRepository(getDb());
  // The feed's jobs, for the company an application the tracker keeps is for.
  const jobs = new JobsRepository(getDb());
  const keptLetters = new KeptLetters(getDb());
  // The queue's applications, for whose names count where an answer is checked.
  const queue = new QueueRepository(getDb());
  // Site access (SPEC 2.7): for the agent's run, and for the why card to read a company's own site.
  const access = createSiteAccess();
  // Each job's posting, read from its board once while the panel is open: for the why card's
  // hooks, and the company's own site it links to; the company an application is for (SPEC
  // 4.14's company names); the posting's sentence asking for no AI (SPEC 2.4); and its language,
  // for a question too short to tell its own.
  const { postingFor, companyAt, noAiAskedAt, withPostingAt } = jobReads({
    recordAt: (address) => records.at(address),
    jobAt: (jobId) => jobs.get(jobId),
  });
  const askedFor = askedForIn({ postingFor, companyAt, inUse: () => profileInUse(sources) });
  // Whose names count where an answer is checked before it's put in (SPEC 4.14), but the
  // application at an address.
  const theirsAt = (address: string | undefined) =>
    theirsIn({ records, queue, jobs, profiles: sources.profiles, bank: sources.bank }, address);
  // An employer that asks for no AI (SPEC 2.4): the sentence in its posting that says so, read in
  // code, and what the person chose at the company, kept in settings. For the panel and the agent.
  const noAi = {
    asked: noAiAskedAt,
    chosenAt: (company: string) => noAiChoiceAt(settings, company),
    keep: (company: string, choice: NoAiChoice) => keepNoAiChoice(settings, company, choice),
  };
  // What a job's fit is worked out from, as the Jobs page gives it: the profile in use, and the
  // feed's jobs with their postings.
  const keptJobs = {
    fitInUse: () => fitInUse(sources, new Date()),
    jobAt: (jobId: string) => jobs.get(jobId),
    keptAt: (jobId: string) => getDb().postings.get(jobId),
  };
  // The job is read in the frame its form is in, by that frame's script's name, else in the
  // page's own frame, where it shows. Their AI reads its place and pay where the page gave none,
  // its request logged; one that hasn't answered in time is let go, and the job kept without.
  const saving = {
    ...savingIn(
      getDb(),
      (tabId, frame) =>
        (frame === undefined
          ? createClient(PageContract, tabTransport(tabId, 0))
          : createClient(PageContract, tabTransport(tabId), { to: frame }))('readPosting', {}),
      (task) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          signal: AbortSignal.timeout(PLACE_AND_PAY_TAKE_AT_MOST),
        }),
    ),
    fitOf: fitOfKept({ ...keptJobs, recordOf: (id) => records.get(id) }),
  };
  // Someone's LinkedIn page, read in the page's own frame at the person's press (SPEC 4.10, 2.4).
  const people = addingPeople(getDb(), (tabId) =>
    createClient(PageContract, tabTransport(tabId, 0))('readPerson', {}),
  );
  // Whether they've used the LinkedIn states, which then don't explain themselves.
  const linkedIn = linkedInUseIn(settings);
  const formUse = formUseIn(settings);
  const agentUse = agentUseIn(settings);
  // The page menu's presses, kept by the background: the tab's address, where the browser says
  // it, tells whether it still shows the page pressed on.
  const menu = besideTabs(sessionMenuSaves(), async (tabId) => (await browser.tabs.get(tabId)).url);
  // Applications sent by hand on the boards' pages, kept by the background the same way.
  const handSent = handSentsBeside(
    sessionHandSents(),
    async (tabId) => (await browser.tabs.get(tabId)).url,
  );
  // The day's totals (SPEC 2.9), where the panel's fills are counted.
  const totals = new Totals(getDb());
  // Said once a fill or the agent's run starts: they've had fillfree fill a form.
  const markFilled = () => settings.set('filledBefore', true);
  // The person's search, for the panel's quiet pages: the applications with their interviews,
  // and the weekly goal, kept read.
  const search = searchView(records, jobs, new KeptInterviews(getDb(), totals), settings);
  // The jobs kept since the Jobs page was last looked at, for the panel away from a job.
  const kept = keptView(jobs, settings);
  // The same with their fits, which take longer to work out than the opening card should wait.
  const fresh = keptView(jobs, settings, {
    fitsOf: newJobFits({
      fitInUse: keptJobs.fitInUse,
      postingsOf: (ids) => getDb().postings.bulkGet([...ids]),
    }),
  });
  // The week on a finish's card, and "I sent it" for the page's application (DESIGN 7).
  const sends = sendsFrom(records, search);
  // The jobs "Apply" opened tabs for, to name one while its page loads.
  const opened = sessionOpenedTabs();
  const application = createApplication({
    look: (at, asked) => lookBeside({ at, asked, opened }),
    watch: (changed) => {
      const stops = [watchBeside(changed), watchOpened(changed, opened)];
      return () => {
        for (const stop of stops) stop();
      };
    },
    answers: () => answersOf(sources),
    profileCount: () => sources.profiles.count(),
    formIn: (tabId, frame) => formIn(tabId, frame),
    reload: (tabId) => void browser.tabs.reload(tabId),
    typedIn: (tabId) => typedInPage(tabId),
    go: (tabId, address) => void browser.tabs.update(tabId, { url: address }),
    keepResume: (profileId, file) => sources.files.keepResume(profileId, file),
    keepAnswer: ({ question, topic, words, company }) =>
      sources.bank.keepAnswer({ question, category: categoryOf(topic), words, company }),
    kept: () => sources.bank.keptAnswers(),
    theirs: theirsAt,
    stories: {
      asking: async () => ({
        entries: await sources.bank.list(),
        notAsked: await settings.get('notAskedKinds'),
        // With no AI of theirs, nothing writes an answer from what they tell.
        canHear: (await connections.connected()).length > 0,
        // Read with the bank before each draft, so a change in Settings reaches the next one.
        chosen: await settings.get('voiceChosen'),
        polish: await settings.get('writingPolish'),
      }),
      keep: (story, id) => sources.bank.keepStory(story, id),
      // What a question's one tap question was told, kept on the entry it asked about.
      settle: (id, settled) => sources.bank.update(id, (entry) => settle(entry, settled)),
      // What could be tapped to tell one, in one request logged against the application.
      suggest: async (question, where, application) => {
        const from = suggestFrom(question, where, await askedFor(application));
        if (from === undefined) return [];
        return momentsFor(from, (task) =>
          runOnYourAi(task, {
            connections,
            build: (connection) => providerFor(connection, working),
            onDevice: () => readyOnDevice(deps.languageModel),
            log: usage,
            ...(application === undefined ? {} : { application }),
            // The card has fillfree's own choices meanwhile, and after.
            signal: AbortSignal.timeout(SUGGESTING_TAKES_AT_MOST),
          }),
        );
      },
    },
    // What a how-you-work card gave, kept on the how-I-work shelf under the profile in use until
    // they share it (SPEC 4.14).
    taps: {
      keep: (given) => sources.bank.create(tapEntry(given)),
      share: (id, profileId) => sources.bank.keepFor(id, profileId).then(() => undefined),
    },
    // Views on an opinion question from their AI, for the opinion card to offer (SPEC 4.14). Its
    // request is logged against the application, as each of the why card's below is.
    views: (question, application) =>
      viewsFor(question, (task) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          ...(application === undefined ? {} : { application }),
          // As hearing a story: the card asks for their view in a line meanwhile, and after.
          signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
        }),
      ),
    // What a person might do on a way-of-working question, and what for, for the how-you-work
    // card to offer (DESIGN 6, "What they do, from their AI"), logged as the views are.
    ways: (question, application) =>
      waysFor(question, (task) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          ...(application === undefined ? {} : { application }),
          // As the views: the card asks how they do it in a line meanwhile, and after.
          signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
        }),
      ),
    // The kind of a question its wording doesn't say, and its taps, read with the job and their
    // resume, in one request logged against the application (SPEC 4.14).
    sort: (question, application) =>
      sortQuestion(
        question,
        (task) =>
          runOnYourAi(task, {
            connections,
            build: (connection) => providerFor(connection, working),
            onDevice: () => readyOnDevice(deps.languageModel),
            log: usage,
            ...(application === undefined ? {} : { application }),
            // Its question's own card asks it meanwhile, so it never waits on this.
            signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
          }),
        () => askedFor(application),
        // The panel asks only of open questions, in a box of several lines.
        { open: true },
      ),
    // A form's questions matched to those of answers kept before, in one request logged against
    // the application, for their cards to offer (DESIGN 7, "Earlier answers to a question asked
    // another way").
    match: (now, earlier, application) =>
      matchKept(now, earlier, (task) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          ...(application === undefined ? {} : { application }),
          // Their cards ask meanwhile, so nothing waits on this long.
          signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
        }),
      ),
    // The company's hooks in the job's posting, for the why card to offer (SPEC 4.14): what their
    // AI finds in it, checked, or with none, or where it fails, the posting's own words.
    hooks: async (address, application, { withAi } = { withAi: true }) => {
      const posting = await postingFor(address);
      if (posting === undefined) return { hooks: [], planted: [] };
      return hooksFor(posting.parts, posting.company, (task) =>
        // Held where the employer asks for no AI (SPEC 2.4): the posting's own hooks, in code.
        !withAi
          ? Promise.reject(new Error('Their AI is held for this application.'))
          : runOnYourAi(task, {
              connections,
              build: (connection) => providerFor(connection, working),
              onDevice: () => readyOnDevice(deps.languageModel),
              log: usage,
              ...(application === undefined ? {} : { application }),
              // As hearing a story: the card offers its taps and the line meanwhile.
              signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
            }),
      );
    },
    noAi,
    // The company's own site the posting links to, for the why card to read at a press (SPEC 4.14
    // with 2.7): only with an AI of theirs to read it with, and only the pages `siteOf` picks.
    site: siteService({
      hasAi: async () => (await connections.connected()).length > 0,
      posting: postingFor,
      access,
      ask: (task, application) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          ...(application === undefined ? {} : { application }),
          // As the posting's hooks: the card says it's reading meanwhile.
          signal: AbortSignal.timeout(HEARING_TAKES_AT_MOST),
        }),
    }),
    // A web search for the company the posting names, for the why card to run at a press (SPEC
    // 4.14): only on an AI whose own search quotes its pages, saying first what it costs.
    webSearch: webSearchService({
      ais: () =>
        yourAis(
          connections,
          (connection) => providerFor(connection, working),
          () => readyOnDevice(deps.languageModel),
        ),
      posting: postingFor,
      ask: (task, application) =>
        runOnYourAi(task, {
          connections,
          build: (connection) => providerFor(connection, working),
          onDevice: () => readyOnDevice(deps.languageModel),
          log: usage,
          ...(application === undefined ? {} : { application }),
          signal: AbortSignal.timeout(SEARCHING_TAKES_AT_MOST),
        }),
    }),
    // A question the bank covers, written from one entry on their AI and checked in code, with one
    // more request where a sentence trips a tell-tale (SPEC 4.14): each let go when its card is
    // skipped, or after 45 seconds, and logged against the application it's for. A story is told to
    // whoever reads for the job, and in another shape than their last; a question too short to tell
    // its language is answered in its posting's.
    write: async (answering, { signal, application }) =>
      inTurn(
        settings,
        await withPostingAt(
          answering,
          application?.address,
          application === undefined ? undefined : { page: application.title },
        ),
        (told) =>
          writeAnswer(told, (task) =>
            runOnYourAi(task, {
              connections,
              build: (connection) => providerFor(connection, working),
              onDevice: () => readyOnDevice(deps.languageModel),
              log: usage,
              ...(application === undefined ? {} : { application }),
              signal: AbortSignal.any([signal, AbortSignal.timeout(WRITING_TAKES_AT_MOST)]),
            }),
          ),
      ),
    // What "Not quite me" teaches, kept as Settings keeps their choices.
    reasons: {
      choose: (end) => settings.update('voiceChosen', (chosen) => ({ ...chosen, ...end })),
      polish: (polish) => settings.set('writingPolish', polish),
    },
    changes: {
      keep: (change) => changed.create(change),
      drop: (id) => changed.delete(id),
      under: (profileId) => changed.under(profileId),
    },
    // What they filled in at each application, and how it opened, so a draft elsewhere opens
    // otherwise (SPEC 4.14).
    records: {
      keep: async (at, answered, from) => {
        const record = await records.keepAnswered(at, answered);
        // Its entry notes the application as one that used it (SPEC 4.14). One deleted
        // meanwhile has nothing to note it on.
        if (from !== undefined) {
          await sources.bank.recordUse(from, record.id).catch((error: unknown) => {
            logger.warn('Panel: an entry’s use in an application wasn’t kept', error);
          });
        }
        return record;
      },
      openings: async (question, address, kind) =>
        openingsFor(await records.list(), question, address, kind),
      sent: async (id) => (await records.get(id))?.answers,
      used: (entry, id) => sources.bank.recordUse(entry, id),
    },
    // A kind of question they said not to ask about again, from any capture card.
    turnOffKind: (kind) =>
      settings.update('notAskedKinds', (kinds) =>
        kinds.includes(kind) ? kinds : [...kinds, kind],
      ),
    whereIs,
    companyAt,
    // The job's fit, as the Jobs page gives it.
    fitAt: fitHere({
      ...keptJobs,
      recordAt: (address) => records.at(address),
      postingFor,
      companyAt,
    }),
    // Their cover letter for the job, attached at "Fill it" as its page's "Download PDF" makes
    // it, in their resume's template (a template that can't be read is Plain, as there).
    letterAt: letterHere({
      recordAt: (address) => records.at(address),
      stampAt: async (jobId) => (await getDb().postings.get(jobId))?.stamp,
      letterOf: (jobId, profile, stamp) => keptLetters.of(jobId, profile, stamp),
      template: () => settings.get('resumeTemplate').catch((): TemplateId => 'plain'),
      // Loaded only for a letter to attach: the panel's own script carries no PDF maker.
      pdf: async (...letter) => (await import('../../app/panel/letter-pdf')).letterPdf(...letter),
    }),
    // What drew them to a job they saved, for the why card at its question (SPEC 4.14).
    whyAt: (address) => saving.whyAt(address),
    // What they told the company before, from the tracker's records (SPEC 2.4).
    told: async (company, address) => toldTo(await records.list(), company, address),
    // How far the agent goes by itself, for the agent's button and its line (SPEC 4.9).
    agentMode: () => settings.get('agentMode'),
    // Whether they've filled a form before, for what "What goes in" folds (DESIGN 7).
    filled: { before: () => settings.get('filledBefore'), now: markFilled },
    totals,
    pace: fillPace,
  });
  // A press of fillfree's icon while the panel's open: it looks again beside a form on a site to
  // allow, and closes anywhere else (`icon-heard.ts`).
  const heard = iconHeard({
    opened: Date.now(),
    windowOf: async () => (await browser.windows.getCurrent()).id,
    formToAllow: async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return tab?.id !== undefined && (await formToAllowIn(tab.id)) !== undefined;
    },
    look: () => void application.again(),
    close: () => {
      window.close();
    },
  });
  listen(IconNews, {
    pressed: (pressed) => {
      void heard(pressed);
      return undefined;
    },
  });
  // The fields a run left for the person, ringed on the page while the panel is open.
  // The agent (SPEC 4.9): on the person's AI, as every other task is, and its ring on the page
  // over the panel's one line, with the person's rings, and the fields it stopped for them on
  // while its card shows.
  let ring: AgentRing | undefined;
  const ringListeners = new Set<() => void>();
  const agent = agentPanel((tabId, title, site, puts) => {
    // By its page's title too, as the panel's own fill has it: some name it nowhere else.
    const itsCompany = (address: string) => companyAt(address, title);
    return agentServices({
      tabId,
      title,
      ...(site === undefined ? {} : { site }),
      puts,
      pace: fillPace(),
      totals,
      filled: markFilled,
      // Each kept answer a run put in names the application on its entry (SPEC 4.14).
      ...notedOnKeep(records, sources.bank),
      companyAt: itsCompany,
      answeredAt: async (address) => (await records.at(address))?.answers,
      log: usage,
      policy: () => agentPolicy(settings, records),
      whereIs,
      // The company of the page the agent fills, and whose names count but its own (SPEC 4.14).
      namesAt: async (address) => {
        const [company, theirs] = await Promise.all([
          itsCompany(address).catch(() => undefined),
          theirsAt(address).catch(() => undefined),
        ]);
        return {
          ...(company === undefined ? {} : { company }),
          ...(theirs === undefined ? {} : { theirs }),
        };
      },
      // Held as the panel is where an employer asks for no AI, till they choose their AI there.
      noAi: {
        asked: noAi.asked,
        companyAt: itsCompany,
        chosenAt: noAi.chosenAt,
        chosenHere: (address) => application.noAiChosenHere(address),
      },
      connections,
      build: (connection) => providerFor(connection, working),
      // With the answers they kept from earlier forms, as "Fill it" has them.
      answers: () => answersWithKept(sources),
      mayUse: access.has,
      ring: (acting) => {
        ring = acting;
        for (const listener of ringListeners) listener();
      },
    });
  });
  // What the agent's runs put in, known before the look that follows a run begins.
  countWhenPut(agent, application.ranHere);
  // When the run needs the person or ends: one notification, and the toolbar icon marked in the
  // highlighter's yellow until they start again or go back (SPEC 4.9).
  lookWhenOver(agent, () => void application.again());
  holdWhenAsked(agent, application.hold);
  endAtSubmit(agent, application);
  followAgent(agent, {
    // Its press is answered in the background, which outlives the panel.
    notify: (notice) => {
      notifyOfAgent(notice, agent.shown().tabId);
    },
    mark: (on) => {
      const yellow = getComputedStyle(document.documentElement).getPropertyValue('--highlighter');
      void browser.action.setBadgeBackgroundColor({ color: yellow.trim() });
      void browser.action.setBadgeText({ text: on ? ' ' : '' });
    },
  });
  holdRings(application, ringLine, {
    acting: () => ring,
    asked: agent.asked,
    ready: agent.ready,
    subscribe: (listener) => {
      ringListeners.add(listener);
      const stopAgent = agent.subscribe(listener);
      return () => {
        ringListeners.delete(listener);
        stopAgent();
      };
    },
  });
  const aiIsHere = aiIsHereIn(settings);
  const root = document.getElementById('root');
  if (root) {
    createRoot(root).render(
      <StrictMode>
        <InUiLanguage>
          <ThemeProvider initial={theme} settings={settings}>
            {/* "Report it" opens the report on the dashboard: the panel's own page has none. */}
            <DashboardAddress.Provider value={browser.runtime.getURL('/dashboard.html')}>
              <CountedIn.Provider value={totals}>
                <AiIsHere.Provider value={aiIsHere}>
                  <ClearableHere.Provider
                    value={clearableIn(getDb(), browser.runtime.getURL('/dashboard.html'))}
                  >
                    <Boundary
                      step="form"
                      around={(said) => <PanelSaid>{said}</PanelSaid>}
                      onFail={() => {
                        // A run's "Stop" went with the panel.
                        application.stop();
                        agent.stop();
                      }}
                    >
                      <SidePanel
                        notice={(alone) => (
                          <FinishSetupInPanel
                            settings={settings}
                            open={openOnboarding}
                            alone={alone}
                          />
                        )}
                        search={search}
                        fresh={<NewJobs kept={fresh} search={search} />}
                        kept={kept}
                        application={application}
                        agent={agent}
                        onAddResume={() => {
                          openOnboarding(addressOf('resume'));
                        }}
                        connecting={connecting}
                        onAllowSite={(url) => access.request(url)}
                        saving={saving}
                        people={people}
                        linkedIn={linkedIn}
                        formUse={formUse}
                        agentUse={agentUse}
                        menu={menu}
                        handSent={handSent}
                        sends={sends}
                        onAllowMicrophone={() => {
                          // Settings, at its "Microphone": the browser can ask there, as it can't here.
                          void browser.tabs.create({
                            url: `${browser.runtime.getURL('/dashboard.html')}?focus=microphone${settingsAt('privacy')}`,
                          });
                        }}
                      />
                    </Boundary>
                  </ClearableHere.Provider>
                </AiIsHere.Provider>
              </CountedIn.Provider>
            </DashboardAddress.Provider>
          </ThemeProvider>
        </InUiLanguage>
      </StrictMode>,
    );
  }
}

void start();
