import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { browser } from 'wxt/browser';
import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import { NoRouteError } from '../../ai/run-task';
import type { BoardComing } from '../../job-board/coming';
import { EVERYWHERE } from '../../job-board/places';
import { logger } from '../../lib/logger';
import type { ResumeSummary } from '../../resume/summary';
import { ERRORS } from '../../errors/errors';
import { ResumeError } from '../../resume/text';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { Waiting } from '../../ui/components/Waiting';
import { putInUse } from '../ai-sign-in/in-use';
import { AiStep, type AiRead } from './AiStep';
import { ConnectKey } from './ConnectKey';
import { ConnectServer, isServerKind } from './ConnectServer';
import { profileInUse } from '../answers';
import { placesSeen } from '../feed/board-for';
import { fixProfile, removeFromProfile, restoreToProfile } from '../profile/changes';
import desk from './desk.module.css';
import { OwnPaper } from './OwnPaper';
import { CheckProfile, NoDetails } from './ProfileStep';
import { isKeyKind } from './key-providers';
import { doubtsOf, ResumeStep, type ResumeState } from './ResumeStep';
import { LARGEST_RESUME, TOO_BIG, unreadBy, WRONG_KIND } from './resume-words';
import { keepBasics } from './basics';
import { settingsAt } from '../router';
import { connectionName } from '../settings/connection-name';
import { StepBar } from './StepBar';
import { LateUnread } from './LateUnread';
import { LogoBar, Opening } from './SetupPage';
import { Acts, StepPage } from './StepPage';
import { AnswerOnce } from './AnswerOnce';
import { useFinishedSteps } from './finished';
import type { Browser } from './pin-words';
import type { ToolbarApi } from './pinned';
import { PinStep } from './PinStep';
import { PracticeDone } from './PracticeDone';
import type { PracticeOutcome } from './practice-done';
import { PracticeStep } from './PracticeStep';
import type { WhyDraft, WhyRequest } from './why-draft';
import type { Restored, Restoring } from './restore';
import { type Back, type JobsComing, WelcomeBack } from './WelcomeBack';
import { firstNameOf, type SetRecord, YouAreSet } from './YouAreSet';
import type { BankRepository } from '../../bank/repository';
import type { Totals } from '../../totals/totals';
import { Welcome } from './Welcome';
import {
  addressOf,
  isAfter,
  profilesShowing,
  stepBefore,
  stepOf,
  visitFrom,
  visitInto,
  type StepId,
} from './steps';

/** The provider an address asks to connect: `#/connect/gemini` connects Gemini. */
const connecting = (hash: string) => /^#\/connect\/([a-z-]+)$/.exec(hash)?.[1];

/**
 * How long "you're set" waits for a resume read still going before it says what setup made: a read
 * takes under a second, and past this it's shown on their paper as it goes.
 */
const READ_WAIT_MS = 2000;

/**
 * How long leaving setup for the dashboard waits for setup's own writes to be kept: they take
 * moments, and past this a write that hangs doesn't hold the person here.
 */
const LEAVING_WAIT_MS = 1000;

/**
 * Setup's own writes (the step it's on, what it counted), so leaving for the dashboard can wait
 * for them: going to another page ends any not kept yet.
 */
class SetupWrites {
  private all: Promise<unknown> = Promise.resolve();

  /** One more to wait for; one that fails is logged. */
  keep(write: Promise<unknown>): void {
    const kept = write.catch((error: unknown) => {
      logger.warn('Onboarding: setup could not keep a change', error);
    });
    this.all = Promise.all([this.all, kept]);
  }

  /** Once all so far are kept, or `most` ms on, whichever is first. */
  kept(most: number): Promise<unknown> {
    return Promise.race([
      this.all,
      new Promise((resolve) => {
        setTimeout(resolve, most);
      }),
    ]);
  }
}

/**
 * The last resume read, where it went into the profile a read now would: else it's another's, and
 * this one has none yet.
 */
const readBefore = (summary: ResumeSummary | undefined, own: Profile | undefined): ResumeState =>
  summary === undefined || summary.profileId !== own?.id
    ? { status: 'empty', summary }
    : { status: 'read', fileName: summary.fileName, summary };

/** Whether the address names nothing yet, as when onboarding opens by itself. */
const isBare = (hash: string) => hash === '' || hash === '#' || hash === '#/';

/**
 * Onboarding (SPEC 4.1): from install to a filled practice application, one step at a time. Every
 * step has its own address, so the browser's back button goes back a step, and the step on screen
 * is kept, so leaving and coming back picks up there. An address with no step says so.
 */
export function Onboarding({
  connections,
  settings,
  restore,
  importResume,
  fillResume,
  profiles,
  bank,
  toolbar,
  browserName,
  draftWhy,
  totals,
  startJobs,
  getJobs,
  jobsComing,
}: {
  connections: Connections;
  settings: Pick<SettingsRepository, 'get' | 'set' | 'update'>;
  /** The day's totals (SPEC 2.9), for setup's steps, its resume and the kind of AI connected. */
  totals: Pick<Totals, 'countOnce'>;
  /** Has the job board's jobs start to come, ahead of what says which of them fit. */
  startJobs: () => void;
  /**
   * Has the job board's jobs downloaded and the Jobs page's list made of them, so both are there by
   * the time the page opens: whether they are. Asked for once setup is past the resume, which says
   * where they live and what to score jobs by, and again on its last screen, for what they've said
   * since. Also when a backup is in.
   */
  getJobs: () => Promise<boolean>;
  /** How far they've come, as the background tells it. */
  jobsComing: {
    subscribe: (listener: () => void) => () => void;
    value: () => BoardComing | undefined;
  };
  /** Restores a backup file, or throws with what to tell the person. */
  restore: (file: File, tell: (now: Restoring) => void) => Promise<Restored>;
  /**
   * Reads a resume into a profile, the one named or else the one forms get, or throws a
   * ResumeError in the person's words.
   */
  importResume: (file: File, into?: string) => Promise<ResumeSummary>;
  /**
   * Has the person's AI fill in what code missed in the resume, once per resume; resolves with how
   * many parts it filled. `onSending` is told when a request goes out.
   */
  fillResume: (onSending: () => void) => Promise<number>;
  /** The profiles, for "check your profile" to show the one the resume filled. */
  profiles: Pick<ProfilesRepository, 'get' | 'list' | 'update' | 'create'>;
  /** The answer bank, for "answer once" to save its answers on the first shelf, and "so far" and
   * "you're set" to count them. */
  bank: Pick<
    BankRepository,
    'standingAnswers' | 'saveStanding' | 'saveWorkRights' | 'onShelf' | 'saveNextRole'
  >;
  /** The browser's `action` API, for "pin it" to tell when fillfree is pinned. */
  toolbar: ToolbarApi;
  /** The browser fillfree is in, for "pin it" to say where its extensions menu is. */
  browserName: Browser;
  /** The person's AI writing the practice run's why card draft; nothing when it can't. */
  draftWhy?: (request: WhyRequest, signal: AbortSignal) => Promise<WhyDraft | undefined>;
}) {
  const [hash, setHash] = useState(() => location.hash);
  // So leaving for the dashboard can wait for setup's writes.
  const [writes] = useState(() => new SetupWrites());
  // On a visit from Profiles for a new profile's "Another resume", the profile it's read into.
  const into = visitInto(location.search);
  // A resume read on this visit to the resume step finished it: the bar's segment plays SPEC 4.1's
  // medium moment, as the AI step's.
  const [resumeJustFinished, setResumeJustFinished] = useState(false);
  // An AI connected on this visit to the AI step, in place or on a connect page that came back to
  // it: its card and, when it finished the step, the bar's segment play SPEC 4.1's medium moment.
  // Leaving the step ends the visit, so coming back later shows them still.
  const [freshAi, setFreshAi] = useState<readonly string[]>([]);
  /** What the newest of them wrote as it was tried. */
  const [aiWrote, setAiWrote] = useState<string>();
  /** Whether it has yet to read the resume, as it couldn't answer when it was connected. */
  const isReadLeft = useRef(false);
  const [aiJustFinished, setAiJustFinished] = useState(false);
  // Every question done on this visit to "answer once": its segment fills, as every finished step's.
  const [answersJustFinished, setAnswersJustFinished] = useState(false);
  // Pinned on this visit to "pin it": the bar's segment plays the medium moment, as the AI step's.
  const [pinJustFinished, setPinJustFinished] = useState(false);
  // Pinned on this visit, finishing the step, until the pin step's moment has landed and it says so.
  const [pinLanding, setPinLanding] = useState(false);
  // The practice run's result, for practice done, kept while this page is open: a reload shows the
  // practice done without its numbers, never made-up ones. Submitted on this visit, the bar's
  // segment plays the medium moment there.
  const [practiceOutcome, setPracticeOutcome] = useState<PracticeOutcome>();
  const [practiceJustFinished, setPracticeJustFinished] = useState(false);
  /** What a backup brought back, once one is restored from the welcome. */
  const [back, setBack] = useState<Back>();
  /** How the job board's jobs stand after it: nothing where they have the board off. */
  const [jobs, setJobs] = useState<JobsComing['status']>();
  const told = useSyncExternalStore(jobsComing.subscribe, jobsComing.value);
  const coming = useMemo(() => jobs && { status: jobs, told }, [jobs, told]);
  const waitForJobs = useCallback(() => {
    setJobs('coming');
    void getJobs().then((came) => {
      setJobs(came ? 'here' : 'failed');
    });
  }, [getJobs]);
  useEffect(() => {
    const follow = () => {
      setHash(location.hash);
      if (stepOf(location.hash) !== 'resume') setResumeJustFinished(false);
      if (stepOf(location.hash) !== 'answers') setAnswersJustFinished(false);
      if (stepOf(location.hash) !== 'ai') {
        setFreshAi([]);
        setAiJustFinished(false);
      }
      if (stepOf(location.hash) !== 'pin') {
        setPinJustFinished(false);
        setPinLanding(false);
      }
      if (stepOf(location.hash) !== 'practice-done') setPracticeJustFinished(false);
    };
    addEventListener('hashchange', follow);
    return () => {
      removeEventListener('hashchange', follow);
    };
  }, []);

  // Opened from settings to connect an AI or change saved answers, or from Profiles or Documents
  // to add a resume, this is a visit, not setup going on.
  const visit = visitFrom(location.search);
  const current = stepOf(hash);
  // A step finished on a visit isn't setup's, so the totals don't count it.
  const { done, finish: finishStep } = useFinishedSteps(
    settings,
    visit === undefined ? totals : undefined,
  );
  // A step finished is one of setup's writes, so leaving for the dashboard waits for it too.
  const finish = useCallback(
    (step: StepId) => {
      const finishing = finishStep(step);
      writes.keep(finishing);
      return finishing;
    },
    [finishStep, writes],
  );
  // The resume: read in the background while the person keeps going (SPEC 4.1), one file at a time
  // so a later one always lands last, and shown as read when they come back to it.
  const [resume, setResume] = useState<ResumeState>({ status: 'empty' });
  // The profile it's read into, as their own paper shows it: read again on each step, and as what's
  // kept in it changes here.
  const [own, setOwn] = useState<Profile>();
  const findOwn = useCallback(async () => {
    const id = into ?? (await settings.get('profileInUse'));
    return id === null ? undefined : await profiles.get(id);
  }, [settings, profiles, into]);
  const readOwn = useCallback(async () => {
    setOwn(await findOwn());
  }, [findOwn]);
  // Nothing shows before what's kept has been read, so no step comes up empty and then fills in.
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    void Promise.all([
      settings.get('resumeImport').catch(() => null),
      findOwn().catch(() => undefined),
    ])
      .then(([summary, profile]) => {
        setOwn(profile);
        const last = summary ?? undefined;
        setResume((shown) => {
          if (shown.status === 'read' || shown.summary !== undefined) return shown;
          return shown.status === 'empty' ? readBefore(last, profile) : { ...shown, summary: last };
        });
      })
      .finally(() => {
        setIsOpen(true);
      });
  }, [settings, findOwn]);
  useEffect(() => {
    void findOwn().then(setOwn, () => undefined);
  }, [findOwn, current]);
  const reads = useRef<{ queue: Promise<void>; latest: number }>({
    queue: Promise.resolve(),
    latest: 0,
  });
  // The person's AI reading the resume for what code missed (SPEC 4.1, step 3), in the background:
  // when onboarding opens, when an AI connects, and when a resume has been read. One at a time;
  // each costs nothing once this resume has been filled.
  const [aiRead, setAiRead] = useState<AiRead>({ status: 'idle' });
  const fills = useRef(Promise.resolve());
  const fillResumeRef = useRef(fillResume);
  useEffect(() => {
    fillResumeRef.current = fillResume;
  });
  const readWithAi = useCallback(() => {
    fills.current = fills.current.then(() =>
      fillResumeRef
        .current(() => {
          setAiRead({ status: 'reading' });
        })
        .then(
          async (filled) => {
            setAiRead((shown) => (shown.status === 'reading' ? { status: 'read', filled } : shown));
            if (filled === 0) return;
            // What it added is written onto their paper, with its marks.
            const [summary] = await Promise.all([settings.get('resumeImport'), readOwn()]);
            setResume((shown) =>
              summary !== null && summary.readAt === shown.summary?.readAt
                ? { ...shown, summary }
                : shown,
            );
          },
          (error: unknown) => {
            // No AI that can do it yet isn't a failure: it runs again once one connects.
            if (error instanceof NoRouteError) return;
            logger.warn('Onboarding: the AI could not fill in the resume', error);
            setAiRead((shown) => (shown.status === 'reading' ? { status: 'failed' } : shown));
          },
        ),
    );
  }, [settings, readOwn]);
  useEffect(() => {
    readWithAi();
  }, [readWithAi]);
  const finishRef = useRef(finish);
  const doneRef = useRef(done);
  useEffect(() => {
    finishRef.current = finish;
    doneRef.current = done;
  });
  const readResume = useCallback(
    (file: File) => {
      const fileName = file.name;
      const ticket = ++reads.current.latest;
      // Counted in the day's totals when read in setup, not on a visit to add another resume.
      const counted = (how: 'resume read' | 'resume not read') => {
        if (visit === undefined) writes.keep(totals.countOnce(how));
      };
      if (file.size > LARGEST_RESUME) {
        counted('resume not read');
        setResume(({ summary }) => ({ status: 'unread', fileName, unread: TOO_BIG, summary }));
        // The one still being read before it, if any, is the one they have, for their AI to go over.
        void reads.current.queue.then(readWithAi);
        return;
      }
      setResume(({ summary }) => ({ status: 'reading', fileName, summary }));
      reads.current.queue = reads.current.queue.then(async () => {
        try {
          const summary = await importResume(file, into);
          // What's on the paper comes with the words that say it's read.
          setOwn(await profiles.get(summary.profileId).catch(() => undefined));
          if (ticket !== reads.current.latest) {
            // Kept all the same, and it stays the one they have if the file given since can't be read.
            setResume((shown) => ({ ...shown, summary }));
            await finishRef.current('resume');
            return;
          }
          counted('resume read');
          setResume({ status: 'read', fileName, summary });
          if (stepOf(location.hash) === 'resume' && !doneRef.current.includes('resume')) {
            setResumeJustFinished(true);
          }
          await finishRef.current('resume');
          readWithAi();
        } catch (error) {
          if (ticket !== reads.current.latest) return;
          counted('resume not read');
          const isWrongKind = error instanceof ResumeError && error.problem === 'unsupported';
          const code =
            (error instanceof ResumeError ? error.code : undefined) ?? ERRORS.resumeUnread.code;
          setResume(({ summary }) => ({
            status: 'unread',
            fileName,
            unread: isWrongKind ? WRONG_KIND : unreadBy(code),
            at: stepOf(location.hash),
            summary,
          }));
          readWithAi();
        }
      });
    },
    [importResume, into, readWithAi, totals, visit, profiles, writes],
  );
  /**
   * What setup made, for "you're set", from what's stored rather than this visit's state, so it's read
   * all at once. A resume read still going is waited for first, but only for a while, so what's said
   * of it is what was found.
   */
  const readRecord = useCallback(async (): Promise<SetRecord> => {
    await Promise.race([
      // Never rejects: each read catches its own failure.
      reads.current.queue,
      new Promise((resolve) => {
        setTimeout(resolve, READ_WAIT_MS);
      }),
    ]);
    const [connection, standing, why, finished] = await Promise.all([
      connections.default().catch(() => undefined),
      bank.onShelf('answers').catch(() => []),
      bank.onShelf('why').catch(() => []),
      settings.get('onboardingDone'),
    ]);
    return {
      ai: connection === undefined ? undefined : connectionName(connection),
      answers: standing.length + why.length,
      done: finished,
    };
  }, [connections, bank, settings]);
  const fromSettings = visit === 'settings';
  const forResume = visit === 'profiles' || visit === 'documents';
  const backWords = visit === 'documents' ? 'Back to documents' : 'Back to profiles';
  useEffect(() => {
    // A visit leaves where they stopped in setup as it was, for "pick up where you left off".
    if (visit !== undefined) return;
    if (current !== undefined) {
      writes.keep(settings.set('onboardingStep', current));
      writes.keep(totals.countOnce(`setup reached: ${current}`));
    }
    // Reaching "you're set" is the end: "finish setting up" stops asking.
    if (current === 'set') writes.keep(settings.set('onboardingCompletedAt', Date.now()));
  }, [settings, totals, current, visit, writes]);
  // Whenever the address names no step (on opening, or edited to a bare one later), go to the
  // step the person was on, or the welcome if that can't be read: never a blank page.
  const bare = isBare(hash);
  useEffect(() => {
    if (!bare) return;
    void settings
      .get('onboardingStep')
      .catch(() => null)
      .then((saved) => {
        // Unless the person has moved on meanwhile; and in place of the bare address, so the back
        // button doesn't return to it.
        if (!isBare(location.hash)) return;
        location.replace(addressOf(stepOf(`#/${saved ?? ''}`) ?? 'welcome'));
      });
  }, [settings, bare]);

  // Not while the resume is still being read, as they can go on before it has been.
  const isPastResume = current !== undefined && isAfter('resume', current);
  const canAsk = visit === undefined && isPastResume && resume.status !== 'reading';
  const isAtEnd = canAsk && current === 'set';
  const hasAsked = useRef(false);
  useEffect(() => {
    // Once on the way, however they go through the steps or back, and each time they reach the end.
    if (!canAsk || (hasAsked.current && !isAtEnd)) return;
    hasAsked.current = true;
    void getJobs();
  }, [canAsk, isAtEnd, getJobs]);

  const openDashboard = () =>
    writes.kept(LEAVING_WAIT_MS).then(() => {
      location.assign(browser.runtime.getURL('/dashboard.html'));
    });
  /**
   * Back to the page the visit came from: Documents, or Profiles showing the profile this visit
   * read into where it named one (the one read into, as one named and gone since leaves the read a
   * profile of its own).
   */
  const backFromVisit = () => {
    if (visit === 'documents') {
      location.assign(browser.runtime.getURL('/dashboard.html#/documents'));
      return;
    }
    const readInto = resume.status === 'read' ? resume.summary.profileId : undefined;
    location.assign(
      browser.runtime.getURL(profilesShowing(into === undefined ? undefined : (readInto ?? into))),
    );
  };
  /** Back to the part of Settings that opened the step for a visit. */
  const toSettings = () => {
    const part = settingsAt(current === 'answers' ? 'applying' : 'ai');
    location.assign(`${browser.runtime.getURL('/dashboard.html')}${part}`);
  };
  /** On a visit to add a resume, the top bar's way out leads back where it came from. */
  const outOfVisit = forResume
    ? { onSkip: backFromVisit, skipWords: backWords }
    : { onSkip: openDashboard };
  /** A resume that couldn't be read once they had gone past its step, said on the one they're on. */
  const late = resume.status === 'unread' && current !== 'resume' && (
    <LateUnread isNews={resume.at === current} />
  );
  /** With one that couldn't be read let go, back to what was read before it, if anything was. */
  const letGo = () => {
    if (resume.status === 'unread') setResume(readBefore(resume.summary, own));
  };
  /** The bar over `step`: back a step, and out; on a visit, only the way back where it came from. */
  const bar = (
    step: StepId,
    {
      justFinished = false,
      shownDone = done,
      onBack,
    }: { justFinished?: boolean; shownDone?: readonly string[]; onBack?: () => void } = {},
  ) => {
    const before = stepBefore(step);
    return (
      <>
        <StepBar
          step={step}
          done={shownDone}
          justFinished={justFinished}
          {...(fromSettings ? { onSkip: toSettings, skipWords: 'Back to settings' } : outOfVisit)}
          onBack={
            onBack ??
            (visit !== undefined || before === undefined
              ? undefined
              : () => {
                  location.assign(addressOf(before));
                })
          }
        />
        {late}
      </>
    );
  };
  /** An AI of theirs, connected on this visit. */
  const cameIn = (made: Made) => {
    const { kind, id } = made.connection;
    if (visit === undefined) writes.keep(totals.countOnce(`AI connected: ${kind}`));
    void putInUse(connections, made);
    // Only one that has answered is said to work, with what it wrote.
    if (made.waits === undefined) {
      setFreshAi((ids) => [...ids, id]);
      setAiWrote(made.wrote);
    }
    if (!done.includes('ai')) setAiJustFinished(true);
    // One that couldn't answer yet reads the resume once they go on.
    if (made.waits === undefined) readWithAi();
    else isReadLeft.current = true;
  };
  if (bare || !isOpen) return <Opening />;
  if (current === 'welcome' && back !== undefined) {
    return (
      <WelcomeBack
        back={back}
        coming={coming}
        connections={connections}
        onDashboard={() => void openDashboard()}
        // One of theirs is in use again if it was before. Another takes its place.
        onConnected={(made) => {
          if (made.connection.id !== back.signedOut?.id) void putInUse(connections, made);
        }}
        onConnect={toSettings}
        onAgain={waitForJobs}
      />
    );
  }
  if (current === 'welcome') {
    return (
      <Welcome
        own={own}
        onStart={() => {
          location.assign(addressOf('resume'));
        }}
        onResume={(file) => {
          readResume(file);
          location.assign(addressOf('resume'));
        }}
        // While they're finding the file, as it's most of the wait after it.
        onChooseBackup={startJobs}
        onRestore={async (file, tell) => {
          const restored = await restore(file, tell);
          // Whose they are is a nicety: what came back is said without it.
          const [profile, signedOut, places] = await Promise.all([
            profileInUse({ settings, profiles }).catch(() => undefined),
            connections.signedOut().catch(() => undefined),
            placesSeen(settings).catch(() => [EVERYWHERE]),
          ]);
          if (places.length > 0) waitForJobs();
          // With the board off, what has come since the press goes.
          else startJobs();
          setBack({
            name: firstNameOf(profile?.contact.fullName ?? ''),
            restored,
            signedOut,
          });
        }}
      />
    );
  }
  if (current === 'resume') {
    // On a visit to add a resume, what was read is checked next, then it's back where it came
    // from.
    const goOn = () => {
      location.assign(addressOf(forResume ? 'profile' : 'ai'));
    };
    return (
      <ResumeStep
        key="resume"
        bar={bar('resume', { justFinished: resumeJustFinished })}
        state={resume}
        own={own}
        onFile={readResume}
        onContinue={goOn}
        onBasics={async (basics) => {
          setOwn(await keepBasics({ profiles, settings, into }, basics));
          letGo();
          await finish('resume');
          goOn();
        }}
        // On a visit to add a resume, the top bar's way back is the way out without one.
        {...(!forResume && {
          onSkip: () => {
            if (visit === undefined) writes.keep(totals.countOnce('resume skipped'));
            letGo();
            goOn();
          },
        })}
      />
    );
  }
  if (current === 'ai') {
    // On a visit from settings, the step leads back there, not on through setup.
    const goOn = () => {
      if (fromSettings) toSettings();
      else location.assign(addressOf('profile'));
    };
    return (
      <AiStep
        key="ai"
        bar={bar('ai', { justFinished: aiJustFinished })}
        own={own}
        resume={resume}
        connections={connections}
        settings={settings}
        fresh={freshAi}
        wrote={aiWrote}
        aiRead={aiRead}
        startsOpen={fromSettings}
        onConnected={(here) => {
          if (here !== undefined) cameIn(here);
          void finish('ai');
        }}
        onWithoutAi={() => {
          void finish('ai').then(goOn);
        }}
        onContinue={() => {
          if (isReadLeft.current) readWithAi();
          isReadLeft.current = false;
          void finish('ai').then(goOn);
        }}
        {...(fromSettings ? { continueWords: 'Back to settings' } : {})}
      />
    );
  }
  if (current === 'profile') {
    const goOn = forResume
      ? backFromVisit
      : () => {
          location.assign(addressOf('answers'));
        };
    const toResume = () => {
      location.assign(addressOf('resume'));
    };
    /** The ways on where there's none of theirs to check: a resume, or on without one. */
    const ways = (
      <>
        <Button variant="primary" big onPress={toResume}>
          Add a resume
        </Button>
        <Button
          variant="link"
          big
          onPress={() => {
            if (forResume) goOn();
            else void finish('profile').then(goOn);
          }}
        >
          {forResume ? backWords : 'Go on without one'}
        </Button>
      </>
    );
    if (resume.status === 'reading') {
      return (
        <StepPage
          key="profile"
          bar={bar('profile')}
          title="still reading."
          lead={<Waiting>{`Reading ${resume.fileName} on this device`}</Waiting>}
          desk={<OwnPaper className={desk['own']} isComing />}
          footer={forResume ? undefined : 'You don’t have to wait. You can check it later.'}
        >
          {!forResume && (
            <Acts>
              <Button variant="primary" big onPress={goOn}>
                Continue
              </Button>
            </Acts>
          )}
        </StepPage>
      );
    }
    // Read from a resume, or typed: with neither there's nothing of theirs to check.
    const summary =
      resume.status === 'read'
        ? resume.summary
        : own === undefined
          ? undefined
          : { profileId: own.id, unsure: doubtsOf(resume, own) };
    if (summary === undefined) {
      return (
        <NoDetails
          key="profile"
          bar={bar('profile')}
          title="no details yet."
          lead="Your name, your jobs and where you live come from your resume, and fill most of a form."
        >
          {ways}
        </NoDetails>
      );
    }
    return (
      <CheckProfile
        key="profile"
        profiles={profiles}
        own={own}
        summary={summary}
        isRead={resume.summary?.profileId === summary.profileId}
        bar={bar('profile')}
        onLooksRight={() =>
          // The person vouches for what was read into this profile, doubts and all. What was last
          // read may have gone into another, whose doubts they haven't seen here.
          settings
            .update('resumeImport', (stored) =>
              stored?.profileId === summary.profileId ? { ...stored, unsure: [] } : stored,
            )
            .then((stored) => {
              if (stored) setResume((shown) => ({ ...shown, summary: stored }));
              return finish('profile');
            })
            .then(goOn)
        }
        // The doubts stay, and so does the step in "finish setting up".
        onLater={goOn}
        // The profile the resume filled is gone (deleted, or replaced by a restore).
        missing={
          <NoDetails
            bar={bar('profile')}
            title="that profile isn’t here any more."
            lead="It was deleted, or a backup took its place. Your resume fills it in again."
          >
            {ways}
          </NoDetails>
        }
        onFix={async (field, values) => {
          const { profile, summary: fixed } = await fixProfile(
            { settings, profiles },
            summary.profileId,
            field,
            values,
          );
          if (fixed) setResume((shown) => ({ ...shown, summary: fixed }));
          return profile;
        }}
        onRemove={(field) => removeFromProfile({ profiles }, summary.profileId, field)}
        onRestore={(removed) => restoreToProfile({ profiles }, summary.profileId, removed)}
      />
    );
  }
  if (current === 'answers') {
    return (
      <AnswerOnce
        key="answers"
        bank={bank}
        settings={settings}
        profiles={profiles}
        bar={bar('answers', { justFinished: answersJustFinished })}
        own={own}
        onFinished={(now) => {
          if (now && !done.includes('answers')) setAnswersJustFinished(true);
          void finish('answers');
        }}
        onContinue={(all) => {
          // Finished once each question is answered or left for a form; else "finish setting up" keeps it.
          void (all ? finish('answers') : Promise.resolve()).then(() => {
            if (fromSettings) toSettings();
            else location.assign(addressOf('pin'));
          });
        }}
        {...(fromSettings ? { continueWords: 'Back to settings' } : {})}
      />
    );
  }
  if (current === 'pin') {
    // Pinned on this visit, the bar says so with the step, once its moment has landed (DESIGN 5.4,
    // "Pin it").
    const shownDone = pinLanding ? done.filter((step) => step !== 'pin') : done;
    return (
      <PinStep
        key="pin"
        bar={bar('pin', { justFinished: pinJustFinished, shownDone })}
        own={own}
        toolbar={toolbar}
        browser={browserName}
        onPinned={(now) => {
          // Only the pin that finishes the step holds the bar back; one after an earlier visit's
          // leaves it done.
          if (now && !done.includes('pin')) {
            setPinJustFinished(true);
            setPinLanding(true);
          }
          void finish('pin');
        }}
        onLanded={() => {
          setPinLanding(false);
        }}
        onContinue={(finished) => {
          // Finished once pinned, or where the browser can't say; else "finish setting up" keeps it.
          void (finished ? finish('pin') : Promise.resolve()).then(() => {
            location.assign(addressOf('practice'));
          });
        }}
      />
    );
  }
  if (current === 'practice') {
    return (
      <PracticeStep
        key="practice"
        bar={bar('practice')}
        settings={settings}
        profiles={profiles}
        bank={bank}
        onSubmit={(outcome) => {
          setPracticeOutcome(outcome);
          if (!done.includes('practice')) setPracticeJustFinished(true);
          // Saved before moving on, so leaving straight away never loses the step.
          void finish('practice').then(() => {
            location.assign(addressOf('practice-done'));
          });
        }}
        onAddResume={() => {
          location.assign(addressOf('resume'));
        }}
        {...(draftWhy === undefined ? {} : { draftWhy })}
      />
    );
  }
  if (current === 'practice-done') {
    return (
      <PracticeDone
        key="practice-done"
        bar={bar('practice-done', { justFinished: practiceJustFinished })}
        own={own}
        outcome={practiceOutcome}
        onFinish={() => {
          location.assign(addressOf('set'));
        }}
      />
    );
  }
  if (current === 'set') {
    return (
      <YouAreSet
        key="set"
        bar={
          <>
            <StepBar step="set" done={done} />
            {late}
          </>
        }
        own={own}
        isComing={resume.status === 'reading'}
        readRecord={readRecord}
        onDashboard={() => {
          // Saved before leaving, so leaving straight away never loses the step.
          void finish('set').then(openDashboard);
        }}
      />
    );
  }
  const kind = connecting(hash) ?? '';
  // Each connect page is a way in from the AI step, so connecting there finishes the step and goes
  // back to it, where it says it works, with what it wrote on the sheet.
  if (isKeyKind(kind) || isServerKind(kind)) {
    const toAi = () => {
      location.assign(addressOf('ai'));
    };
    const page = {
      ...{ bar: bar('ai', { onBack: toAi }), own, resume, connections },
      onConnected: (made: Made) => {
        cameIn(made);
        void finish('ai').then(toAi);
      },
      onElsewhere: toAi,
    };
    return isKeyKind(kind) ? (
      <ConnectKey key={kind} kind={kind} {...page} />
    ) : (
      <ConnectServer key={kind} kind={kind} {...page} />
    );
  }
  return (
    <StepPage
      key="none"
      bar={<LogoBar />}
      title="that step isn’t here."
      lead="The address may be from an older fillfree. The dashboard has everything."
      desk={
        <OwnPaper
          className={desk['own']}
          profile={own}
          isComing={resume.status === 'reading'}
          isStill
        />
      }
    >
      <Acts>
        <Button variant="primary" big onPress={() => void openDashboard()}>
          Open the dashboard
        </Button>
      </Acts>
    </StepPage>
  );
}
