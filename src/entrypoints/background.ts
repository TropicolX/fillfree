import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { browserLanguageModel, readyOnDevice } from '../ai/adapters/chrome-ai';
import { chatGptAccount } from '../ai/chatgpt/browser-account';
import { Connections, forWork, providerFor } from '../ai/connections';
import { UsageLog } from '../ai/usage-log';
import { runOnYourAi } from '../ai/your-ai';
import { profileInUse } from '../app/answers';
import { isBoardInUse, placesInUse, placesSeen, theirCountries } from '../app/feed/board-for';
import { fitKeeper } from '../app/feed/fit-scores';
import { startOfDay } from '../app/panel/agent-policy';
import { sessionHandSents } from '../app/panel/hand-sent';
import { sessionMenuSaves } from '../app/panel/menu-saves';
import { saveRead } from '../app/panel/saving';
import { keepAwake, type PowerApi } from '../background/awake';
import { startCalendarReads } from '../background/calendar-reads';
import { BoardNews, startBoard } from '../background/board';
import { showAgentOnClick } from '../background/agent-notices';
import { boardCounts, boardFiles } from '../background/board-files';
import { FeedNews, startFeed } from '../background/feed';
import { openOnboardingOnInstall } from '../background/first-run';
import { handSends } from '../background/hand-sends';
import { addSaveMenu, readPressed, saveFromMenu } from '../background/save-menu';
import { oneAtATime } from '../background/one-at-a-time';
import { QueueNews, queueAlarm, queueSession, queueWindows } from '../background/queue';
import { allowanceBack, queueHold, resumeAlarm } from '../background/queue-allowance';
import { notifyQueue, openQueueOnClick, sumUp } from '../background/queue-notices';
import { notifyReminder, openReminderOnClick, startReminders } from '../background/reminders';
import { startStartupJobs } from '../background/startup-jobs';
import { startTotalsSend } from '../background/totals-send';
import { queueServices } from '../background/queue-services';
import { heldNotice, pauseNotice } from '../app/applications/queue-notices';
import { BankRepository } from '../bank/repository';
import { feedSources } from '../feed/feed';
import { refresh } from '../feed/refresh';
import { comingTeller } from '../job-board/coming';
import { openedStartupJobs } from '../job-board/opened-startup-jobs';
import { STARTUP_JOBS_KEY, startupJobsReader } from '../job-board/startup-jobs';
import { scorer } from '../jobs/fit/score';
import { JobsRepository } from '../jobs/jobs-repository';
import { PLACE_AND_PAY_TAKE_AT_MOST } from '../jobs/place-and-pay';
import { postingKeeper } from '../jobs/postings';
import { logger } from '../lib/logger';
import { openPanel, panels } from '../lib/panels';
import { createClient } from '../messaging/protocol';
import { listen, runtimeTransport } from '../messaging/transports';
import { IconNews, iconPress, keepPressed } from '../background/icon-press';
import { backgroundMarkupReader } from '../offscreen/postings';
import { HandSends } from '../page/contract';
import { createSiteAccess } from '../permissions/access';
import { pagesPressed } from '../permissions/pages-pressed';
import { pressUnderCap } from '../queue/cap';
import { runQueued } from '../queue/queue-run';
import { turnOffIfDone } from '../queue/switch';
import { QueueRepository } from '../queue/queue-repository';
import { queueRunner } from '../queue/runner';
import { SecretStore } from '../secrets/secret-store';
import { calendars } from '../calendars/calendars';
import { finding } from '../calendars/find';
import { KeptInterviews } from '../calendars/kept-interviews';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { getDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { asksFirefox, firefoxPermissions } from '../totals/on';
import { sendTotals, totalsAddress } from '../totals/send';
import { forgetAsFirefoxRemoves } from '../totals/switch';
import { Totals } from '../totals/totals';
import { RecordsRepository } from '../tracker/records-repository';

export default defineBackground(() => {
  // The toolbar icon opens fillfree's side panel, or Firefox's sidebar. The page it's pressed on is
  // kept, as the panel looks for a form to ask about only on one of those.
  const kept = keepPressed((tabId, address) => pagesPressed().keep(tabId, address));
  if (panels.sidePanel) {
    const sidePanel = panels.sidePanel;
    // Opened from fillfree's own code, so the press lets fillfree into its tab (`icon-press.ts`).
    // Said at every start: the browser keeps the behaviour it was last given.
    void sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
    const tell = createClient(IconNews, runtimeTransport);
    const press = iconPress({
      open: (windowId) => {
        sidePanel.open({ windowId }).catch((error: unknown) => {
          logger.warn('Side panel: the icon’s press didn’t open the panel', error);
        });
      },
      kept,
      // With no panel open to hear it, nothing answers, and that's no fault.
      tell: (pressed) => void tell('pressed', pressed).catch(() => undefined),
    });
    browser.action.onClicked.addListener((tab) => void press(tab));
  } else if (panels.sidebarAction) {
    const sidebar = panels.sidebarAction;
    browser.action.onClicked.addListener((tab) => {
      // Straight from the click: Firefox opens a sidebar only in answer to the user.
      void sidebar.toggle();
      void kept(tab);
    });
  }
  browser.runtime.onInstalled.addListener(
    openOnboardingOnInstall(() => {
      void browser.tabs.create({ url: browser.runtime.getURL('/onboarding.html') });
    }),
  );
  // "Save this job to fillfree" in every web page's own menu (SPEC 4.11): it opens the panel and
  // saves the job the page shows, read for that press only.
  const addMenu = () => {
    addSaveMenu(browser.contextMenus).catch((error: unknown) => {
      logger.warn('Save menu: the page menu’s item wasn’t added', error);
    });
  };
  browser.runtime.onInstalled.addListener(addMenu);
  browser.runtime.onStartup.addListener(addMenu);
  const access = createSiteAccess();
  access.forgetRemoved();
  const readTab = readPressed(browser.scripting);
  // Their AI reads a saved job's place and pay where the page gave none, as in the side panel,
  // its request logged; one that hasn't answered in time is let go, and the job kept without.
  const secrets = new SecretStore();
  const languageModel = browserLanguageModel();
  const connections = new Connections(new SettingsRepository(getDb()), secrets);
  const working = forWork({ secrets, chatgpt: chatGptAccount(), languageModel }, connections);
  const usage = new UsageLog(getDb());
  browser.contextMenus.onClicked.addListener(
    saveFromMenu({
      open: (tabId) => {
        openPanel(tabId, 'Save menu');
      },
      save: (tabId, frameId) =>
        saveRead(
          getDb(),
          () => readTab(tabId, frameId),
          'Save menu',
          (task) =>
            runOnYourAi(task, {
              connections,
              build: (connection) => providerFor(connection, working),
              onDevice: () => readyOnDevice(languageModel),
              log: usage,
              signal: AbortSignal.timeout(PLACE_AND_PAY_TAKE_AT_MOST),
            }),
        ),
      presses: sessionMenuSaves(),
    }),
  );
  // The feed, refreshed every 20 minutes, and as an employer is added (SPEC 4.3).
  const settings = new SettingsRepository(getDb());
  const jobs = new JobsRepository(getDb());
  const keepPosting = postingKeeper(getDb(), backgroundMarkupReader());
  const refreshFeed = oneAtATime(() =>
    refresh({
      sources: async () => feedSources(await settings.get('feedEmployers')),
      keep: (listing) => jobs.keep(listing),
      keepPosting,
      readAt: () => settings.get('feedReadAt'),
      wasRead: async (key, at) => {
        await settings.update('feedReadAt', (all) => ({ ...all, [key]: at }));
      },
    }),
  );
  void startFeed(browser.alarms, refreshFeed);
  listen(FeedNews, {
    employersChanged: async () => {
      await refreshFeed();
      return undefined;
    },
  });
  // The job board's files, once the Jobs page has asked for them or they've chosen countries for it
  // (SPEC 4.3b).
  const profileStores = { settings, profiles: new ProfilesRepository(getDb()) };
  const inUse = () => profileInUse(profileStores);
  const fitNow = fitKeeper({ ...profileStores, bank: new BankRepository(getDb()) });
  const wantBoard = startBoard(browser.alarms, {
    isInUse: () => isBoardInUse(getDb(), settings),
    counts: () => boardCounts(getDb()),
    refresh: boardFiles({
      db: getDb(),
      places: () => placesSeen(settings),
      theirs: async () => (await theirCountries(inUse, settings)) ?? [],
      words: async () => {
        const against = (await fitNow(new Date()))?.against;
        return (against && scorer(against))?.words ?? new Set();
      },
      tell: comingTeller().tell,
    }),
  });
  // Startup Jobs' jobs in those countries too, from its feed or with a key of theirs.
  const onStartupJobs = {
    db: getDb(),
    key: () => secrets.get(STARTUP_JOBS_KEY),
    parts: backgroundMarkupReader(),
  };
  const readOpened = openedStartupJobs(onStartupJobs);
  const readListed = startupJobsReader({
    ...onStartupJobs,
    places: () => placesInUse(getDb(), settings),
  });
  const readStartupJobs = startStartupJobs(
    browser.alarms,
    async () => {
      await readOpened();
      await readListed();
    },
    () => browser.runtime.getPlatformInfo(),
  );
  listen(BoardNews, {
    boardWanted: async ({ only }) => {
      const came = await wantBoard(only);
      // After it, as that's when the board is in use. It takes minutes with a key, so nothing waits.
      if (only === undefined) void readStartupJobs();
      return { came };
    },
  });
  // The calendars, read every hour for interviews (SPEC 4.12).
  const reading = calendars({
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
  void startCalendarReads(browser.alarms, () => reading.readEach());
  // The day's totals, sent once a day by a release build (SPEC 2.9).
  const address = totalsAddress();
  if (address !== undefined) {
    const totals = new Totals(getDb());
    void startTotalsSend(browser.alarms, () =>
      sendTotals({
        db: getDb(),
        address,
        on: () => totals.on(),
        about: async () => ({
          version: browser.runtime.getManifest().version,
          browser: import.meta.env.BROWSER,
          os: (await browser.runtime.getPlatformInfo()).os,
        }),
        fetch: (url, init) => fetch(url, init),
      }),
    );
  }
  // In Firefox, its permission for the totals taken away deletes what wasn't sent, from fillfree's
  // settings or Firefox's add-ons manager alike.
  if (asksFirefox()) forgetAsFirefoxRemoves(new Totals(getDb()), firefoxPermissions());
  // The agent's queue (SPEC 4.9): run from here, in a window of its own, two at a time. It
  // looks at the queue as the background starts, carrying on what was running, as a page says
  // it's changed, and at the alarm each minute while it has work.
  const queue = new QueueRepository(getDb());
  // A click on one of the queue's notifications opens the Applications page, and on one of the
  // agent's the application it's about.
  openQueueOnClick();
  showAgentOnClick();
  const servicesFor = queueServices();
  // The computer kept awake while the queue has work, where the browser can and the person let
  // it (SPEC 4.9). WXT's types are Chrome's; Firefox has no power API.
  const stayAwake = keepAwake({
    power: (browser as { power?: PowerApi['power'] }).power,
    permissions: browser.permissions,
  });
  const awake = queueAlarm(
    browser.alarms,
    () => runner.tick(),
    () => browser.runtime.getPlatformInfo(),
  );
  // Every free allowance used up, the queue is held till the first is back, and this alarm
  // carries it on then (SPEC 4.9's "Running out").
  const resumeAt = resumeAlarm(browser.alarms, () => runner.tick());
  const runner = queueRunner({
    queue,
    windows: queueWindows(browser),
    session: queueSession(browser.storage.session),
    run: (item, tabId, stop) =>
      runQueued(
        item,
        servicesFor(item, tabId),
        {
          newWords: () => queue.learned(item.id, { newWords: true }),
          theirs: (what) => queue.learned(item.id, what),
          // Counted with today's sends and the presses under way, under the day's cap.
          pressing: async () => {
            const at = new Date();
            const cap = await settings.get('agentDailyCap');
            await pressUnderCap(getDb(), item.id, { at: at.getTime(), since: startOfDay(at), cap });
          },
        },
        stop,
      ),
    busy: (busy) => {
      awake(busy);
      void stayAwake(busy);
    },
    mayUse: access.has,
    // On from the person's Start (the Applications page) until their Stop, or nothing's left.
    isOn: () => settings.get('queueOn'),
    // As many at once as the person chose, read at each look, so a change takes from the next.
    atOnce: () => settings.get('queueAtOnce'),
    // Counted again as it's turned off, so a job added or a Start meanwhile isn't undone.
    turnOff: () => turnOffIfDone(getDb()),
    // Each pause that needs the person tells them, and the queue done sums up what it worked on
    // since Start or the last summing up: an application that finishes sends nothing of its own
    // (SPEC 4.9).
    paused: (item) => {
      const notice = pauseNotice(item, Date.now());
      if (notice !== undefined) notifyQueue(notice);
    },
    done: () => {
      sumUp(settings, queue, notifyQueue).catch(() => undefined);
    },
    allowanceBack: () => allowanceBack(settings),
    hold: queueHold(settings),
    // Told once as the hold begins: one notification, and the alarm for when it ends.
    ranOut: (until) => {
      resumeAt(until);
      notifyQueue(heldNotice(until));
    },
  });
  listen(QueueNews, {
    queueChanged: () => {
      void runner.tick();
      return undefined;
    },
  });
  void runner.tick();
  // The person's own sends on the boards' pages (SPEC 4.11).
  listen(
    HandSends,
    handSends({
      area: browser.storage.session,
      records: new RecordsRepository(getDb()),
      sents: sessionHandSents(),
    }),
  );
  // The reminders of next steps due (SPEC 4.11).
  openReminderOnClick();
  startReminders(browser.alarms, {
    settings,
    records: new RecordsRepository(getDb()),
    jobs,
    notify: notifyReminder,
  });
  // Feature modules register their listeners here.
});
