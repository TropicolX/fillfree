import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useSpeech } from '../ui/components/use-speech';
import { whichBrowser } from './onboarding/pin-words';
import { browser } from 'wxt/browser';
import { PanelLogo } from '../ui/components/Brand';
import { Button } from '../ui/components/Button';
import { glideRows } from '../ui/components/glide-rows';
import { Offline } from '../ui/components/Offline';
import { Waiting } from '../ui/components/Waiting';
import { logger } from '../lib/logger';
import { Failure } from '../errors/Failure';
import type { AgentPanel, AgentShown } from './panel/agent-panel';
import { AgentView } from './panel/AgentView';
import type { Application } from './panel/application';
import { ApplicationView } from './panel/ApplicationView';
import type { ApplicationActions } from './panel/application-actions';
import { AllowHere } from './panel/AllowHere';
import { AskHere } from './panel/AskHere';
import type { Connecting } from './panel/ConnectHere';
import { JobSaved } from './panel/JobSaved';
import { OpenedPage } from './panel/OpenedPage';
import { PageLoading } from './panel/PageLoading';
import type { HandSentsBeside } from './panel/hand-sent';
import type { MenuSavesBeside } from './panel/menu-saves';
import type { AddingPeople } from './panel/adding-people';
import type { LinkedInUse, Use } from './panel/linkedin-use';
import type { Kept } from './panel/new-jobs';
import type { Live } from './live';
import { AloneCard } from './panel/AloneCard';
import type { Saving } from './panel/saving';
import type { Search } from './panel/search-glance';
import { SaveJobOffer } from './panel/SaveJobOffer';
import { useHandSent } from './panel/use-hand-sent';
import { useTypedOffers } from './panel/use-typed-offers';
import { useMenuSave } from './panel/use-menu-save';
import { useSaveJob } from './panel/use-save-job';
import { useFinishSends, type Sends } from './panel/finish-week';
import { withFilled } from './panel/start';
import { WindowEdge } from './panel/WindowEdge';
import { YourSearch } from './panel/YourSearch';
import styles from './panel.module.css';
import savingStyles from './panel/saving.module.css';

/**
 * The side panel (DESIGN.md section 7): the reference panel's header, with the logo and its one
 * control, and under it what the panel is beside. Beside an application page it's the form's
 * run (SPEC 4.7), with "Stop" as the header's control while a run is on (DESIGN 6's panel
 * header); beside anything else, a way to start. On LinkedIn it holds everything fillfree shows
 * (SPEC 2.6).
 */
/** The header's control while nothing runs: the way to the dashboard. */
const ToDashboard = () => (
  <Button
    variant="secondary"
    compact
    onPress={() => {
      void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') });
    }}
  >
    Dashboard
  </Button>
);

/** What's said in the panel's place where its own code fails, its header over it. */
export const PanelSaid = ({ children }: { children: ReactNode }) => (
  <div className={styles['panel']}>
    <header className={styles['header']}>
      <PanelLogo />
      <ToDashboard />
    </header>
    <main className={styles['body']}>{children}</main>
  </div>
);

const NO_AGENT: AgentShown = { state: { is: 'ready' }, title: '' };
const unsubscribed = () => () => undefined;

export function SidePanel({
  notice,
  search,
  fresh,
  kept,
  application,
  agent,
  onAddResume,
  connecting,
  onAllowSite = () => Promise.resolve(false),
  onAllowMicrophone,
  saving,
  people,
  linkedIn,
  formUse,
  agentUse,
  menu,
  handSent,
  sends,
}: {
  /**
   * What's left of setting up, while no form is open: with the panel `alone`, away from a job, or
   * beside a page with something of its own to do.
   */
  notice?: (alone: boolean) => ReactNode;
  /**
   * The person's applications and their weekly goal (`searchView`): their search is the opening
   * card once they've used the panel, and under the head card on its other quiet pages.
   */
  search?: Live<Search | 'unread' | undefined>;
  /** New jobs, under the search while the panel is away from a job (`NewJobs`). */
  fresh?: ReactNode;
  /** The jobs the feed has kept, for the way to one on the opening card (`keptView`). */
  kept?: Live<Kept | 'unread' | undefined>;
  /** The panel's side of the page beside it. */
  application: Application;
  /** fillfree's agent, applying on the page beside it (SPEC 4.9); left out where it can't. */
  agent?: AgentPanel;
  /** With nothing to fill a form with, the person goes to add their resume. */
  onAddResume: () => void;
  /** What an AI is connected with in the panel, where the agent has none that can drive a page. */
  connecting?: Connecting;
  /**
   * Asks the browser to let fillfree work on the site at an address, at the person's press: asked at once, as
   * browsers only ask while handling the press. Says whether they allowed it.
   */
  onAllowSite?: (url: string) => Promise<boolean>;
  /**
   * Opens where the microphone is allowed (Settings' "Microphone", in a fillfree tab), as the
   * browser can't ask in the side panel. Left out where there's nowhere to send them.
   */
  onAllowMicrophone?: () => void;
  /** Saving the job open beside the panel where fillfree reads only when asked (SPEC 4.11). */
  saving?: Saving;
  /** Adding someone whose LinkedIn page is open beside the panel to an application (SPEC 4.10). */
  people?: AddingPeople;
  /** Whether they've used the LinkedIn states, which then don't explain themselves. */
  linkedIn?: LinkedInUse;
  /** Whether a form has been filled or a job saved from the panel (`formUsed`). */
  formUse?: Use;
  /** Whether the agent's button has been pressed beside a form (`agentUsed`). */
  agentUse?: Use;
  /** The page menu's presses of "Save this job to fillfree", as the panel shows them (SPEC 4.11). */
  menu?: MenuSavesBeside;
  /** Applications the person just sent by hand on the boards' pages, as the panel says them. */
  handSent?: HandSentsBeside;
  /** The week on a finish's card, and "I sent it" for the page's application (`sendsFrom`). */
  sends?: Sends;
}) {
  const seen = useSyncExternalStore(application.subscribe, application.seen);
  // Where this browser would hear the person, for the capture cards' "Say it", and their yes to
  // that, kept for the panel's visit (SPEC 4.14's talking).
  const heard = useSpeech(whichBrowser());
  const speech =
    heard === undefined || onAllowMicrophone === undefined
      ? heard
      : { ...heard, allow: onAllowMicrophone };
  const applying = useSyncExternalStore(
    agent?.subscribe ?? unsubscribed,
    agent?.shown ?? (() => NO_AGENT),
  );
  useEffect(() => application.start(), [application]);
  const filling = seen.is === 'application' && seen.run.state === 'filling';
  const undoing = seen.is === 'application' && seen.run.state === 'undoing';
  const working = applying.state.is === 'starting' || applying.state.is === 'working';
  // Once the agent's run is over, its form as the panel looks at it now, and the way to take out
  // what its runs put in, where the panel looks at the run's tab and frame (DESIGN 7, "The agent's
  // run has a fill's ways back"). The form's view shows that from its start, and says how it went.
  const onRunsTab = seen.is === 'application' && seen.tabId === applying.tabId;
  // The run's form, with what the run has filled there since the panel read it: another frame's
  // form isn't its.
  const { filled } = applying;
  const runSteps =
    onRunsTab && (filled === undefined || filled.frame === seen.frame)
      ? withFilled(seen.steps, filled?.ids ?? [])
      : undefined;
  // The week on a finish's card, and "I sent it" for the page the finish is on: the form's, or
  // the run's where the panel looks at its tab.
  const finishSends = useFinishSends(
    sends,
    seen.is === 'application' && (applying.state.is === 'ready' || onRunsTab)
      ? seen.address
      : undefined,
  );
  // Where the run stopped for the person's answers, and the panel looks at the form it stopped
  // on: the form's view and its cards, to ask them there once read afresh (DESIGN 6, "The agent's
  // stop for the person's answers").
  const stoppedAt = agent?.asked();
  const onStop =
    seen.is === 'application' && stoppedAt?.tabId === seen.tabId && stoppedAt.frame === seen.frame;
  // Once they've dealt with the last of them, the run is over at the submit, and what they wrote
  // there is still offered to keep.
  const offered =
    seen.is === 'application' && seen.storyOffer !== null && runSteps !== undefined && !working;
  const runPut = agent?.put();
  const undoRun =
    runPut !== undefined && onRunsTab && seen.frame === runPut.frame
      ? () => {
          // Where it couldn't be done after all, what the runs put in is kept, to undo again.
          void application.undoRun(runPut, () => {
            agent?.tookOut();
            agent?.back();
          });
        }
      : undefined;
  // The job on a page fillfree reads by itself, to save. While the form fills, the offer stays
  // where it is, unpressed, so the rows under it don't move; after the fill, whether it's kept is
  // looked up again, as filling can keep its application. So it does while a fill is undone.
  const saved = useSaveJob(
    saving,
    applying.state.is === 'ready' && seen.is === 'application' && seen.address !== undefined
      ? { tabId: seen.tabId, frame: seen.frame, address: seen.address }
      : undefined,
    filling || undoing,
  );
  // A job saved from the page's menu in the tab beside the panel, shown while the tab shows the
  // page it was pressed on and the agent isn't at work; saved, it takes the body's place until
  // "Skip" or "Done", as a job saved from the panel does.
  // Asked again at each look, which gives a new `seen`; an application's own changes (a run, a
  // card) give one too, but its page and frame are the same until it's another.
  const looked =
    seen.is === 'application' ? `${String(seen.tabId)} ${seen.frame} ${seen.address ?? ''}` : seen;
  const pressed = useMenuSave(menu, 'tabId' in seen ? seen.tabId : undefined, looked);
  // An application just sent by hand in that tab, said while the tab shows the page that said
  // it went.
  const sentHere = useHandSent(handSent, 'tabId' in seen ? seen.tabId : undefined, looked);
  // What they typed on its page to questions fillfree left them, to offer to keep.
  const tabHere = 'tabId' in seen ? seen.tabId : undefined;
  // A form filled or a job saved from the panel: its opening card no longer explains itself.
  const markUsed = () => {
    void formUse?.use().catch((error: unknown) => {
      logger.warn('Panel: that a form was used wasn’t kept', error);
    });
  };
  const typed = useTypedOffers(application.typedOffers, tabHere, sentHere);
  const idle = applying.state.is === 'ready';
  const fromMenu = idle && pressed.save?.is === 'saved' ? pressed.save.job : undefined;
  // What drew them, kept as the job was saved, is read as the panel looks at the page, and the
  // look beside a form that's also the posting came before the save: at "Done" it looks again,
  // so the form's why question opens with what they tapped (SPEC 4.14). Not once a run has
  // begun, as a new look would put its cards back.
  const lookAfterSaving = () => {
    if (seen.is === 'application' && seen.run.state === 'ready') void application.again();
  };
  // What went wrong with it, while the job isn't found kept another way: then it's no longer
  // so. The panel's own "Save this job" forgets it as it's pressed.
  const unsavedByMenu =
    idle && pressed.save?.is === 'failed' && !saved.kept ? pressed.save.error : undefined;
  // What the form's view and its cards do at the person's presses: the agent's view asks the
  // questions its run stopped on with the same cards, where the panel holds their form.
  const actions = {
    onFill: () => {
      markUsed();
      void application.fill();
    },
    onAgain: () => void application.again(),
    onGoToForm: application.goToForm,
    onReload: application.reload,
    isTypedIn: application.isTypedIn,
    onAddResume,
    onAnswer: application.answer,
    onSkip: application.skip,
    onAskAgain: application.askAgain,
    onOpen: application.open,
    onAttach: application.attach,
    onTick: application.tick,
    onUntick: application.untick,
    onSearch: application.search,
    onUndo: application.undo,
    onShow: application.show,
    onChange: application.change,
    onKeep: application.keep,
    onTellStory: (steps, where) => void application.tellStory(steps, where),
    onHoldStory: application.holdStory,
    onSkipStory: application.skipStory,
    onTypeStory: (steps, where) => void application.typeStory(steps, where),
    onTell: (id) => void application.tell(id),
    onResume: (id) => void application.resume(id),
    onAnswerOneTap: application.answerOneTap,
    onTypeOneTap: application.typeOneTap,
    speech,
    onTurnOffStory: application.turnOffStory,
    onReadCard: application.readCard,
    onWriteTapped: (id, tapped, words) => void application.writeTapped(id, tapped, words),
    onUntap: application.untap,
    onWriteDraft: (id, isAhead) => void application.writeDraft(id, isAhead),
    onSwapDraft: application.swapDraft,
    onNotQuite: (id, reason) => void application.notQuite(id, reason),
    onTone: application.tone,
    onFillDraft: application.fillDraft,
    onUseTaps: application.useTaps,
    onWriteTaps: application.writeTaps,
    onTypeTaps: application.typeTaps,
    onReadSite: application.readSite,
    onSearchWeb: application.searchWeb,
    onTurnOffTaps: application.turnOffTaps,
    onShareKept: application.shareKept,
    onKeepOffer: application.keepOffer,
    onDropOffer: application.dropOffer,
    onChooseNoAi: application.chooseNoAi,
    onChangeNoAi: application.changeNoAi,
  } satisfies ApplicationActions;
  // "Stop" comes as "Fill it" or the agent's button goes, and takes focus, so the keyboard
  // never loses its place. The run is seen from its top, wherever its button was pressed from.
  const stop = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!filling && !working) return;
    scrollTo(0, 0);
    stop.current?.focus({ preventScroll: true });
  }, [filling, working]);
  // Away from a job: not while a press of the page's menu saves, when its line is alone, as "open a
  // job" would say otherwise.
  const opening =
    idle && fromMenu === undefined && pressed.save?.is !== 'saving' && seen.is === 'elsewhere';
  const allowSite = (address: string) =>
    onAllowSite(address).then((allowed) => {
      // Allowed, the page is read as beside any site they allowed.
      if (allowed) void application.again();
      return allowed;
    });
  const body = useRef<HTMLElement>(null);
  useEffect(() => (body.current === null ? undefined : glideRows(body.current)), []);
  return (
    <div className={styles['panel']}>
      <header className={styles['header']} data-pinned={filling || working ? '' : undefined}>
        <PanelLogo />
        {filling || working ? (
          <Button
            variant="stop"
            compact
            onPress={working ? agent?.stop : application.stop}
            ref={stop}
          >
            Stop
          </Button>
        ) : (
          <ToDashboard />
        )}
      </header>
      <main ref={body} className={styles['body']} data-glide-rows>
        <Offline>
          fillfree can still fill in a form. Your AI answers again when you’re back.
        </Offline>
        {/* While the agent's run shows, it's all the body holds: the page it drives moves on,
            and what the panel then sees beside it never shows over the run, nor starts a read
            of its own. */}
        {idle && pressed.save?.is === 'saving' && <Waiting>Saving this job</Waiting>}
        {unsavedByMenu !== undefined && (
          <Failure error={unsavedByMenu} className={savingStyles['unsaved']} step="saving" />
        )}
        {fromMenu !== undefined && (
          <JobSaved
            job={fromMenu}
            fitOf={saving?.fitOf}
            keepWhy={saved.keepWhy}
            speech={speech}
            undo={async () => {
              const off = (await saving?.unsave?.(fromMenu)) ?? false;
              if (off) {
                pressed.done();
                saved.lookAgain(true);
                lookAfterSaving();
              }
              return off;
            }}
            onDone={() => {
              pressed.done();
              saved.lookAgain();
              lookAfterSaving();
            }}
          />
        )}
        {opening && (
          <AloneCard formUse={formUse} kept={kept} search={search} focus={pressed.back} />
        )}
        {idle && fromMenu === undefined && seen.is === 'loading' && <PageLoading job={seen.job} />}
        {idle && fromMenu === undefined && seen.is === 'opened' && (
          <OpenedPage job={seen.job} hidden={seen.hidden} allow={seen.allow} onAllow={allowSite} />
        )}
        {applying.state.is === 'ready' && fromMenu === undefined && seen.is === 'ask' && (
          <AskHere
            tabId={seen.tabId}
            page={seen.page}
            saving={saving}
            people={people}
            speech={speech}
            linkedIn={linkedIn}
            onRead={() => void application.readHere()}
          />
        )}
        {applying.state.is === 'ready' && fromMenu === undefined && seen.is === 'allow' && (
          <AllowHere key={seen.address} address={seen.address} onAllow={allowSite} />
        )}
        {agent !== undefined && applying.state.is !== 'ready' && (
          <AgentView
            shown={applying}
            {...(runSteps === undefined ? {} : { steps: runSteps })}
            {...(undoRun === undefined ? {} : { onUndo: undoRun })}
            {...(onStop || offered ? { form: { seen, actions } } : {})}
            sends={finishSends}
            onBack={agent.back}
            onAgain={agent.again}
            connecting={connecting}
            onCarryOn={agent.carryOn}
            onShow={agent.show}
            onAllow={(url) => {
              // A no, or the browser's prompt closed, skips the job (SPEC 2.7).
              void onAllowSite(url).then((allowed) => {
                if (allowed) agent.carryOn();
                else agent.notAllowed();
              });
            }}
            onNoAi={(choice, { address, company }) => {
              void application.chooseNoAiFor(address, company, choice).then(() => {
                if (choice === 'their-ai') agent.carryOn();
                else agent.back();
              });
            }}
          />
        )}
        {/* Saved, the job takes the body's place until "Skip" or "Done". */}
        {applying.state.is === 'ready' &&
          fromMenu === undefined &&
          seen.is === 'application' &&
          saved.pressed.is === 'saved' && (
            <JobSaved
              job={saved.pressed.job}
              fitOf={saving?.fitOf}
              keepWhy={saved.keepWhy}
              speech={speech}
              undo={async () => {
                const off = await saved.undo();
                if (off) lookAfterSaving();
                return off;
              }}
              onDone={() => {
                saved.done();
                lookAfterSaving();
              }}
            />
          )}
        {applying.state.is === 'ready' &&
          fromMenu === undefined &&
          seen.is !== 'elsewhere' &&
          seen.is !== 'looking' &&
          seen.is !== 'loading' &&
          seen.is !== 'opened' &&
          seen.is !== 'ask' &&
          seen.is !== 'allow' &&
          saved.pressed.is !== 'saved' && (
            <ApplicationView
              seen={seen}
              {...(seen.is === 'application' && saved.offered
                ? {
                    saveJob: (as: 'pill' | 'link') => (
                      <SaveJobOffer
                        // Pressed, it's tried in the place of the page menu's press.
                        save={{
                          ...saved,
                          save: () => {
                            pressed.forget();
                            markUsed();
                            saved.save();
                          },
                        }}
                        as={as}
                        site={seen.site}
                      />
                    ),
                  }
                : {})}
              {...(agent !== undefined &&
              seen.is === 'application' &&
              // The agent is their AI at work, so it's offered only where their AI isn't held:
              // where an employer asks for no AI, once they choose to use it (SPEC 2.4).
              (seen.noAi === null || seen.noAi.chose === 'their-ai')
                ? {
                    onApply: () => {
                      markUsed();
                      agent.apply(seen.tabId, seen.title, seen.site, seen.company, seen.job);
                    },
                  }
                : {})}
              agentUse={agentUse}
              sentByHand={sentHere}
              sends={finishSends}
              {...(tabHere === undefined || sentHere === undefined
                ? {}
                : {
                    typedOffer: {
                      offers: typed.offers,
                      onKeep: async (chosen) => {
                        await application.keepTyped(tabHere, sentHere.id, chosen);
                        typed.settle(sentHere.id);
                      },
                      onDrop: typed.drop,
                    },
                  })}
              {...actions}
            />
          )}
        {/* The search, where the opening card hasn't it, new jobs away from a job, then what's
            left of setup: not while a form is open, its run or the agent's, and not while the
            panel first looks at the page or the page loads, so none shows only to go. */}
        {idle &&
          seen.is !== 'application' &&
          seen.is !== 'looking' &&
          seen.is !== 'loading' &&
          seen.is !== 'opened' && (
            <>
              {!opening && search !== undefined && <YourSearch view={search} />}
              {seen.is === 'elsewhere' && fresh}
              {notice?.(seen.is === 'elsewhere')}
            </>
          )}
      </main>
      <WindowEdge />
    </div>
  );
}
