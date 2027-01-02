import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { InUiLanguage } from '../../ui/InUiLanguage';
import { browserLanguageModel, readyOnDevice } from '../../ai/adapters/chrome-ai';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { Connections, forWork, providerFor } from '../../ai/connections';
import { UsageLog } from '../../ai/usage-log';
import { NoRouteError } from '../../ai/run-task';
import { runOnYourAi } from '../../ai/your-ai';
import { browser } from 'wxt/browser';
import { aiIsHereIn } from '../../app/ai-is-here';
import { clearableIn } from '../../app/clearable';
import { profileInUse } from '../../app/answers';
import { listAsLeft } from '../../app/feed/as-left';
import { placesSeen, theirCountries } from '../../app/feed/board-for';
import { fitKeeper } from '../../app/feed/fit-scores';
import { withJobsInWorker } from '../../app/feed/jobs-worker';
import { listAhead } from '../../app/feed/list-ahead';
import { comingNow } from '../../job-board/coming';
import { Onboarding } from '../../app/onboarding/Onboarding';
import { SetupPage } from '../../app/onboarding/SetupPage';
import { Boundary } from '../../errors/Boundary';
import { ClearableHere } from '../../errors/MakeRoom';
import { DashboardAddress, ShownAt } from '../../errors/Failure';
import { whichBrowser } from '../../app/onboarding/pin-words';
import { restoreBackup } from '../../app/onboarding/restore';
import { checkedDraft, whyDraftTask } from '../../app/onboarding/why-draft';
import { BoardNews } from '../../background/board';
import { oneAtATime } from '../../background/one-at-a-time';
import { BankRepository } from '../../bank/repository';
import { FilesRepository } from '../../files/files-repository';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import { fillWithAi } from '../../resume/fill-with-ai';
import { importResume } from '../../resume/import';
import { firstTheme, ThemeProvider } from '../../app/theme';
import { SecretStore } from '../../secrets/secret-store';
import { logger } from '../../lib/logger';
import { createClient } from '../../messaging/protocol';
import { runtimeTransport } from '../../messaging/transports';
import { getDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { CountedIn } from '../../totals/shown';
import { Totals } from '../../totals/totals';
import { applyTheme, resolveTheme } from '../../ui/theme';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import '../../ui/between-pages.css';
import { AiIsHere } from '../../ui/components/Offline';

/**
 * Onboarding. The saved theme is applied before the first paint, as on the dashboard, but the paint
 * isn't held for it: where it's slow to read, the page is there without it.
 */
async function start() {
  const settings = new SettingsRepository(getDb());
  const { initial: theme, saved } = await firstTheme(settings);
  applyTheme(
    document.documentElement,
    resolveTheme(theme, matchMedia('(prefers-color-scheme: dark)').matches),
  );
  const db = getDb();
  const secrets = new SecretStore();
  const connections = new Connections(settings, secrets);
  const profiles = new ProfilesRepository(db);
  const files = new FilesRepository(db);
  const bank = new BankRepository(db);
  const log = new UsageLog(db);
  const totals = new Totals(db);
  const deps = { secrets, chatgpt: chatGptAccount(), languageModel: browserLanguageModel() };
  const working = forWork(deps, connections);
  const fitNow = fitKeeper({ settings, profiles, bank });
  // Going through them all takes a lot of memory, so never twice at once.
  const listJobs = oneAtATime(() =>
    withJobsInWorker(browser.runtime.getURL('/job-list.js'), (read) =>
      listAhead({
        read,
        asLeft: listAsLeft({
          ...{ db, places: () => placesSeen(settings) },
          theirs: () => theirCountries(() => profileInUse({ settings, profiles }), settings),
          version: browser.runtime.getManifest().version,
        }),
        seenAt: () => settings.get('feedSeenAt'),
        fitAgainst: () => fitNow(new Date()),
      }),
    ).catch((error: unknown) => {
      logger.warn('Onboarding: the Jobs page’s list couldn’t be made ready', error);
    }),
  );
  const wantJobs = () =>
    createClient(BoardNews, runtimeTransport)('boardWanted', {}).then(
      ({ came }) => came,
      (error: unknown) => {
        logger.warn('Onboarding: the job board couldn’t be asked for', error);
        return false;
      },
    );
  const getJobs = async () => {
    const came = await wantJobs();
    if (came) await listJobs();
    return came;
  };
  const jobsComing = comingNow();
  const aiIsHere = aiIsHereIn(settings);
  const root = document.getElementById('root');
  if (root) {
    createRoot(root).render(
      <StrictMode>
        <InUiLanguage>
          <ThemeProvider initial={theme} saved={saved} settings={settings}>
            <DashboardAddress.Provider value={browser.runtime.getURL('/dashboard.html')}>
              <CountedIn.Provider value={totals}>
                <AiIsHere.Provider value={aiIsHere}>
                  <ClearableHere.Provider
                    value={clearableIn(getDb(), browser.runtime.getURL('/dashboard.html'))}
                  >
                    <ShownAt.Provider value={{ step: 'onboarding' }}>
                      <Boundary step="onboarding" around={(said) => <SetupPage>{said}</SetupPage>}>
                        <Onboarding
                          connections={connections}
                          settings={settings}
                          restore={(file, tell) => restoreBackup(db, file, tell)}
                          importResume={(file, into) =>
                            importResume(file, {
                              profiles,
                              settings,
                              files,
                              ...(into !== undefined && { into }),
                            })
                          }
                          profiles={profiles}
                          bank={bank}
                          toolbar={browser.action}
                          browserName={whichBrowser()}
                          totals={totals}
                          startJobs={() => void wantJobs()}
                          getJobs={getJobs}
                          jobsComing={jobsComing}
                          draftWhy={(request, signal) =>
                            runOnYourAi(whyDraftTask(request), {
                              connections,
                              build: (connection) => providerFor(connection, working),
                              onDevice: () => readyOnDevice(deps.languageModel),
                              log,
                              signal,
                            })
                              .then((written) => {
                                const draft = checkedDraft(written);
                                if (draft === undefined) throw new Error('It had no answer in it.');
                                return draft;
                              })
                              .catch((error: unknown) => {
                                // No AI connected, or the card stopped waiting, is no failure: the card
                                // writes the draft itself.
                                if (error instanceof NoRouteError || signal.aborted)
                                  return undefined;
                                logger.warn(
                                  'Onboarding: the AI could not write the why card draft',
                                  error,
                                );
                                throw error;
                              })
                          }
                          fillResume={(onSending) =>
                            fillWithAi({
                              profiles,
                              settings,
                              run: (task) =>
                                runOnYourAi(task, {
                                  connections,
                                  build: (connection) => providerFor(connection, working),
                                  log,
                                  onSending,
                                }),
                            })
                          }
                        />
                      </Boundary>
                    </ShownAt.Provider>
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
