import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { browser } from 'wxt/browser';
import type { Connections } from '../../ai/connections';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import { NoRouteError } from '../../ai/run-task';
import type { BoardComing } from '../../job-board/coming';
import { EVERYWHERE } from '../../job-board/places';
import { logger } from '../../lib/logger';
import type { ResumeSummary } from '../../resume/summary';
import { ERRORS } from '../../errors/errors';
import { ResumeError } from '../../resume/text';
import type { SettingsRepository } from '../../storage/settings';
import { Highlighter, PanelLogo } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { AiStep, type AiRead } from './AiStep';
import { ConnectKey } from './ConnectKey';
import { ConnectServer, isServerKind } from './ConnectServer';
import { profileInUse } from '../answers';
import { placesSeen } from '../feed/board-for';
import { fixProfile, removeFromProfile, restoreToProfile } from '../profile/changes';
import { CheckProfile } from './ProfileStep';
import { isKeyKind } from './key-providers';
import styles from './onboarding.module.css';
import { ResumeStep, writingTime, type ResumeState } from './ResumeStep';
import { SoFar, type SoFarStep } from './SoFar';
import { settingsAt } from '../router';
import { connectionName } from '../settings/connection-name';
import { StepBar } from './StepBar';
import { StepPage } from './StepPage';
import { AnswerOnce } from './AnswerOnce';
import { useFinishedSteps } from './finished';
import { foundIn } from './found';
import { lockIcon } from './lock-icon';
import type { Browser } from './pin-words';
import type { ToolbarApi } from './pinned';
import { PinStep } from './PinStep';
import { PracticeDone } from './PracticeDone';
import type { PracticeOutcome } from './practice-done';
import { PracticeStep } from './PracticeStep';
import type { WhyDraft, WhyRequest } from './why-draft';
import type { Restored } from './restore';
import { type Back, type JobsComing, WelcomeBack } from './WelcomeBack';
import { firstNameOf, type SetRecord, YouAreSet } from './YouAreSet';
import type { BankRepository } from '../../bank/repository';
import { PROVIDER_KINDS } from '../../ai/providers';
import type { Totals } from '../../totals/totals';
import { Welcome } from './Welcome';
import {
  addressOf,
  isAfter,
  nextStep,
  profilesShowing,
  stepOf,
  STEPS,
  visitFrom,
  visitInto,
  type StepId,
} from './steps';

/** The provider an address asks to connect: `#/connect/gemini` connects Gemini. */
const connecting = (hash: string) => /^#\/connect\/([a-z-]+)$/.exec(hash)?.[1];

/** Resumes are rarely over 1 MB; past this, a file is something else. */
const LARGEST_RESUME = 20_000_000;

/**
 * How long "you're set" waits for a resume read still going, so its record plays whole; a read
 * takes under a second, and past this the screen comes up with the read shown as it goes.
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

/** Whether the address names nothing yet, as when onboarding opens by itself. */
const isBare = (hash: string) => hash === '' || hash === '#' || hash === '#/';

/** A step's name, as a step with no screen of its own shows it: "Answer once". */
const nameOf = (step: StepId) => {
  const found = STEPS.find(({ id }) => id === step);
  return found && 'name' in found ? found.name : step;
};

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
  restore: (file: File) => Promise<Restored>;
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
  profiles: Pick<ProfilesRepository, 'get' | 'list' | 'update'>;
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
  // A read on this visit to the resume step is written into its boxes one after another (DESIGN
  // 5.4, the resume step's read); until the last is, nothing on the step says it's read.
  // `finishing` when it's the read that finishes the step: then the bar's segment waits too, where
  // a later file leaves it done.
  const [resumeWriting, setResumeWriting] = useState<{ finishing: boolean }>();
  // An AI connected on this visit to the AI step, in place or on a connect page that came back to
  // it: its card and, when it finished the step, the bar's segment play SPEC 4.1's medium moment.
  // Leaving the step ends the visit, so coming back later shows them still.
  const [freshAi, setFreshAi] = useState<readonly string[]>([]);
  const [aiJustFinished, setAiJustFinished] = useState(false);
  // Whether any AI is connected, for the AI step's title, on a visit from settings too. Read again
  // on each step; the AI step waits for the first read, so its title never changes as it opens.
  const [aiConnected, setAiConnected] = useState<boolean>();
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
  // What a read found, from the profile it went into, for its card: none where that can't be read.
  const foundFor = useCallback(
    (profileId: string) =>
      profiles.get(profileId).then(
        (profile) => (profile === undefined ? undefined : foundIn(profile)),
        () => undefined,
      ),
    [profiles],
  );
  useEffect(() => {
    void Promise.all([settings.get('resumeImport'), into ?? settings.get('profileInUse')])
      .catch(() => [null, null] as const)
      .then(async ([summary, target]) => {
        // The last resume read, where it went into the profile a read now would: else it's
        // another's, and this one has none yet.
        if (summary?.profileId !== target) return;
        const file = { name: summary.fileName, size: summary.size };
        const found = await foundFor(summary.profileId);
        setResume((shown) =>
          shown.status === 'empty'
            ? { status: 'read', file, summary, ...(found !== undefined && { found }) }
            : shown,
        );
      });
  }, [settings, into, foundFor]);
  // `failed`: the latest read's failure, once it's settled, for the record on "you're set".
  const reads = useRef<{ queue: Promise<void>; latest: number; failed?: ResumeState | undefined }>({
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
            // The top bar's numbers match what's stored (SPEC 4.1).
            const summary = await settings.get('resumeImport');
            // What it found too, as the AI's read added to it.
            const found = summary === null ? undefined : await foundFor(summary.profileId);
            setResume((shown) =>
              shown.status === 'read' && summary?.readAt === shown.summary.readAt
                ? { ...shown, summary, ...(found !== undefined && { found }) }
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
  }, [settings, foundFor]);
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
      const shown = { name: file.name, size: file.size };
      const ticket = ++reads.current.latest;
      reads.current.failed = undefined;
      // A new file ends any writing in of the last, whatever becomes of it.
      setResumeWriting(undefined);
      // Counted in the day's totals when read in setup, not on a visit to add another resume.
      const counted = (how: 'resume read' | 'resume not read') => {
        if (visit === undefined) writes.keep(totals.countOnce(how));
      };
      if (file.size > LARGEST_RESUME) {
        counted('resume not read');
        reads.current.failed = {
          status: 'error',
          file: shown,
          message:
            'That file is over 20 MB, so it may not be a resume. Save yours as a PDF or a Word file, then try again.',
        };
        setResume(reads.current.failed);
        return;
      }
      setResume({ status: 'reading', file: shown });
      reads.current.queue = reads.current.queue.then(async () => {
        try {
          const summary = await importResume(file, into);
          const found = await foundFor(summary.profileId);
          if (ticket !== reads.current.latest) return;
          counted('resume read');
          // News for the next step only if it lands there: read while they're still on the step,
          // they see it finished, and the pill on the next one is settled, not rolled up again.
          const here = stepOf(location.hash) === 'resume';
          setResume({
            status: 'read',
            file: shown,
            summary,
            fresh: !here,
            ...(found !== undefined && { found }),
          });
          const finishing = here && !doneRef.current.includes('resume');
          if (finishing) setResumeJustFinished(true);
          const writing = here ? writingTime(found) : 0;
          if (writing > 0) {
            setResumeWriting({ finishing });
            setTimeout(() => {
              if (ticket === reads.current.latest) setResumeWriting(undefined);
            }, writing);
          }
          await finishRef.current('resume');
          readWithAi();
        } catch (error) {
          if (ticket !== reads.current.latest) return;
          counted('resume not read');
          const { words, code } =
            error instanceof ResumeError
              ? { words: error.message, code: error.code }
              : ERRORS.resumeUnread;
          reads.current.failed = {
            status: 'error',
            file: shown,
            message: words,
            ...(code === undefined ? {} : { code }),
          };
          setResume(reads.current.failed);
        }
      });
    },
    [importResume, into, readWithAi, totals, visit, foundFor, writes],
  );
  // What setup has given fillfree so far, for the summary beside the steps' titles: the AI in use
  // and how many answers are saved, read again on each step. First setup only: a visit has none.
  const [soFar, setSoFar] = useState<{ ai: string | undefined; answers: number }>({
    ai: undefined,
    answers: 0,
  });
  const readSoFar = useCallback(
    () =>
      Promise.all([connections.default(), bank.onShelf('answers'), bank.onShelf('why')]).then(
        ([connection, standing, why]) => ({
          ai: connection === undefined ? undefined : connectionName(connection),
          answers: standing.length + why.length,
        }),
      ),
    [connections, bank],
  );
  useEffect(() => {
    let open = true;
    connections.connected().then(
      (found) => {
        if (open) setAiConnected(found.length > 0);
      },
      () => {
        if (open) setAiConnected(false);
      },
    );
    return () => {
      open = false;
    };
  }, [connections, current]);
  useEffect(() => {
    if (visit !== undefined) return;
    let open = true;
    void readSoFar().then((read) => {
      if (open) setSoFar(read);
    });
    return () => {
      open = false;
    };
  }, [visit, readSoFar, current]);
  /**
   * What setup has so far, beside the title of `step`, for StepPage or a step's own page: the step
   * finished on this visit, `fresh`, takes the highlighter; `shown`, the resume and the steps done
   * as the step shows them, where its moment hasn't yet said so. First setup only: a visit has none.
   */
  const soFarBeside = (
    step: SoFarStep,
    fresh: boolean,
    shown: { resume?: ResumeState; done?: readonly string[] } = {},
  ) =>
    visit === undefined
      ? {
          beside: (
            <SoFar
              step={step}
              resume={shown.resume ?? resume}
              ai={soFar.ai}
              answers={soFar.answers}
              done={shown.done ?? done}
              fresh={fresh ? step : undefined}
            />
          ),
        }
      : {};
  /**
   * The record whole for "you're set", from what's stored rather than this visit's state, so it's
   * read all at once before the screen shows: the resume read into the profile in use, the steps
   * finished, the AI and the answers. A resume read still going is waited for first, so the record
   * says what it found, or that it couldn't read it; but only for a while, so the screen always
   * comes up, with the read then shown as it goes.
   */
  const readRecord = useCallback(async (): Promise<SetRecord> => {
    const settled = await Promise.race([
      // Never rejects: each read catches its own failure.
      reads.current.queue.then(() => true),
      new Promise<false>((resolve) => {
        setTimeout(() => {
          resolve(false);
        }, READ_WAIT_MS);
      }),
    ]);
    const [given, finished, summary, inUse] = await Promise.all([
      readSoFar().catch(() => ({ ai: undefined, answers: 0 })),
      settings.get('onboardingDone').catch(() => []),
      settings.get('resumeImport').catch(() => null),
      settings.get('profileInUse').catch(() => null),
    ]);
    const stored = (): ResumeState =>
      summary?.profileId === inUse
        ? { status: 'read', file: { name: summary.fileName, size: summary.size }, summary }
        : (reads.current.failed ?? { status: 'empty' });
    return {
      ...(settled && { resume: stored() }),
      ai: given.ai,
      answers: given.answers,
      done: finished,
    };
  }, [readSoFar, settings]);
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

  const openDashboard = () => {
    void writes.kept(LEAVING_WAIT_MS).then(() => {
      location.assign(browser.runtime.getURL('/dashboard.html'));
    });
  };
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
  if (bare) return null;
  if (current === 'welcome' && back !== undefined) {
    return (
      <WelcomeBack
        back={back}
        coming={coming}
        onDashboard={openDashboard}
        onConnect={toSettings}
        onAgain={waitForJobs}
      />
    );
  }
  if (current === 'welcome') {
    return (
      <Welcome
        onStart={() => {
          location.assign(addressOf('resume'));
        }}
        // While they're finding the file, as it's most of the wait after it.
        onChooseBackup={startJobs}
        onRestore={async (file) => {
          const restored = await restore(file);
          // Whose they are is a nicety: what came back is said without it.
          const [profile, ais, connected, places] = await Promise.all([
            profileInUse({ settings, profiles }).catch(() => undefined),
            connections.list().catch(() => []),
            connections.connected().catch(() => []),
            placesSeen(settings).catch(() => [EVERYWHERE]),
          ]);
          if (places.length > 0) waitForJobs();
          // With the board off, what has come since the press goes.
          else startJobs();
          setBack({
            name: firstNameOf(profile?.contact.fullName ?? ''),
            restored,
            mustReconnect: ais.length > connected.length,
          });
        }}
        setup={
          <SoFar step="welcome" resume={resume} ai={soFar.ai} answers={soFar.answers} done={done} />
        }
      />
    );
  }
  if (current === 'resume') {
    // On a visit to add a resume, what was read is checked next, then it's back where it came
    // from.
    const goOn = () => {
      location.assign(addressOf(forResume ? 'profile' : 'ai'));
    };
    // Read, once it's written into the boxes: then the title, the lead, what setup has so far and,
    // where this read finishes the step, the bar's segment all say so, with the card's own words,
    // as its last box is filled.
    const read = resume.status === 'read' && resumeWriting === undefined;
    const shown: ResumeState =
      resume.status === 'read' && !read ? { status: 'reading', file: resume.file } : resume;
    return (
      <StepPage
        key="resume"
        bar={
          <StepBar
            step="resume"
            done={resumeWriting?.finishing ? done.filter((step) => step !== 'resume') : done}
            justFinished={resumeJustFinished}
            {...outOfVisit}
          />
        }
        // Once read, the title says so, as the AI and pin steps' do (DESIGN, "A step's words once
        // it's done"): swept in when it's read on this visit, there at once on a later one.
        title={
          read ? (
            <>
              your resume is{' '}
              <Highlighter key="read" size="step" {...(resumeJustFinished ? { sweepAt: 0 } : {})}>
                read.
              </Highlighter>
            </>
          ) : (
            <>
              drop your{' '}
              <Highlighter key="drop" size="step" sweepAt={0}>
                resume.
              </Highlighter>
            </>
          )
        }
        // Two sentences either way, as every step's lead, so its lines don't change as the read
        // finishes and the card under it stays where it is (measured, 320 to 1440 wide).
        lead={
          read
            ? 'fillfree read it on this device and filled in your profile. It’s what fills your forms.'
            : 'fillfree reads it on this device and fills in your profile. A PDF or Word file works.'
        }
        footer={
          <>
            {lockIcon}
            It stays on this device unless you connect an AI.
          </>
        }
        {...soFarBeside('resume', resumeJustFinished && read, { resume: shown })}
      >
        <ResumeStep
          state={resume}
          writing={resumeWriting !== undefined}
          onFile={readResume}
          onContinue={goOn}
          // On a visit to add a resume, the top bar's way back is the way out without one.
          {...(!forResume && {
            onSkip: () => {
              if (visit === undefined) writes.keep(totals.countOnce('resume skipped'));
              goOn();
            },
          })}
        />
      </StepPage>
    );
  }
  if (current === 'ai') {
    if (aiConnected === undefined) return null;
    // On a visit from settings, the step leads back there, not on through setup.
    const goOn = () => {
      if (fromSettings) toSettings();
      else location.assign(addressOf('profile'));
    };
    return (
      <StepPage
        key="ai"
        bar={
          <StepBar
            step="ai"
            done={done}
            justFinished={aiJustFinished}
            onSkip={fromSettings ? goOn : openDashboard}
            {...(fromSettings ? { skipWords: 'Back to settings' } : {})}
          />
        }
        // Once an AI is connected, the title says so, as the pin step's does once pinned (DESIGN,
        // "The AI step's title, once connected"): swept in when it's connected on this visit, on a
        // highlighter of its own, as the one "ai." was drawn on has finished its sweep.
        title={
          !aiConnected ? (
            <>
              pick your{' '}
              <Highlighter key="pick" size="step" sweepAt={0}>
                ai.
              </Highlighter>
            </>
          ) : (
            <>
              your ai is{' '}
              <Highlighter key="connected" size="step" {...(aiJustFinished ? { sweepAt: 0 } : {})}>
                connected.
              </Highlighter>
            </>
          )
        }
        // What an AI is for, in the practice run's own question; which one to pick is on the cards
        // it names.
        lead="Your AI writes the answers that need words, like what you’re looking for in your next role. You can change it any time."
        {...soFarBeside('ai', aiJustFinished)}
        footer={
          <>
            {lockIcon}
            Your AI reads your resume once, then only what each question needs.
          </>
        }
      >
        <AiStep
          connections={connections}
          settings={settings}
          fresh={freshAi}
          aiRead={aiRead}
          onConnected={(here) => {
            if (here !== undefined) {
              if (visit === undefined) writes.keep(totals.countOnce(`AI connected: ${here.kind}`));
              setSoFar((was) => ({ ...was, ai: connectionName(here) }));
              setAiConnected(true);
              setFreshAi((ids) => [...ids, here.id]);
              if (!done.includes('ai')) setAiJustFinished(true);
              readWithAi();
            }
            void finish('ai');
          }}
          onWithoutAi={() => {
            void finish('ai').then(goOn);
          }}
          onContinue={() => {
            void finish('ai').then(goOn);
          }}
          {...(fromSettings ? { continueWords: 'Back to settings' } : {})}
        />
      </StepPage>
    );
  }
  /**
   * A step with no screen of its own: its name, and "continue". On a visit to add a resume, as
   * "check your profile" is with no resume read, nothing on it was done, and both ways out lead
   * back where it came from.
   */
  const plainStep = (step: StepId) => {
    const next = nextStep(step);
    return (
      <StepPage
        key={step}
        bar={step === 'set' ? undefined : <StepBar step={step} done={done} {...outOfVisit} />}
        {...(step === 'profile' && soFarBeside('profile', false))}
        // The title is the step's display headline, which stays lowercase (DESIGN 4).
        title={`${nameOf(step).toLowerCase()}.`}
      >
        <form
          className={styles['actions']}
          onSubmit={(event) => {
            event.preventDefault();
            if (forResume) {
              backFromVisit();
              return;
            }
            // Saved before moving on, so leaving straight away never loses the step.
            void finish(step).then(() => {
              if (next === undefined) openDashboard();
              else location.assign(addressOf(next));
            });
          }}
        >
          <Button variant="primary" type="submit">
            {forResume ? backWords : 'Continue'}
          </Button>
        </form>
      </StepPage>
    );
  };
  if (current === 'profile' && resume.status === 'read') {
    const goOn = forResume
      ? backFromVisit
      : () => {
          location.assign(addressOf('answers'));
        };
    return (
      <CheckProfile
        key="profile"
        profiles={profiles}
        summary={resume.summary}
        bar={<StepBar step="profile" done={done} {...outOfVisit} />}
        {...soFarBeside('profile', false)}
        onLooksRight={() => {
          // The person vouches for what was read, doubts and all.
          void settings
            .update('resumeImport', (stored) => stored && { ...stored, unsure: [] })
            .then((summary) => {
              if (summary) {
                setResume((shown) => (shown.status === 'read' ? { ...shown, summary } : shown));
              }
              return finish('profile');
            })
            .then(goOn);
        }}
        // The doubts stay, and so does the step in "finish setting up".
        onLater={goOn}
        // The profile the resume filled is gone (deleted, or replaced by a restore).
        missing={plainStep('profile')}
        onFix={async (field, values) => {
          const { profile, summary } = await fixProfile(
            { settings, profiles },
            resume.summary.profileId,
            field,
            values,
          );
          if (summary) {
            setResume((shown) => (shown.status === 'read' ? { ...shown, summary } : shown));
          }
          return profile;
        }}
        onRemove={(field) => removeFromProfile({ profiles }, resume.summary.profileId, field)}
        onRestore={(removed) => restoreToProfile({ profiles }, resume.summary.profileId, removed)}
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
        bar={
          <StepBar
            step="answers"
            done={done}
            justFinished={answersJustFinished}
            onSkip={fromSettings ? toSettings : openDashboard}
            {...(fromSettings ? { skipWords: 'Back to settings' } : {})}
          />
        }
        {...soFarBeside('answers', answersJustFinished)}
        onFinished={(now) => {
          const news = now && !done.includes('answers');
          // The count first, so the summary's row says the step's own when it comes in, not the
          // one read as the step opened. A count it couldn't read never holds up the step.
          const counted =
            visit === undefined ? readSoFar().then(setSoFar, () => undefined) : Promise.resolve();
          void counted.then(() => {
            if (news) setAnswersJustFinished(true);
            return finish('answers');
          });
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
    // Pinned on this visit, the bar and what setup has so far say so with the step, once its
    // moment has landed (DESIGN 5.4, "Pin it").
    const shownDone = pinLanding ? done.filter((step) => step !== 'pin') : done;
    return (
      <PinStep
        key="pin"
        bar={
          <StepBar
            step="pin"
            done={shownDone}
            justFinished={pinJustFinished}
            onSkip={openDashboard}
          />
        }
        {...soFarBeside('pin', pinJustFinished && !pinLanding, { done: shownDone })}
        toolbar={toolbar}
        browser={browserName}
        onPinned={(now) => {
          // Only the pin that finishes the step holds the bar and So far back; one after an
          // earlier visit's leaves them done.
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
        bar={<StepBar step="practice" done={done} onSkip={openDashboard} />}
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
        bar={
          <StepBar
            step="practice-done"
            done={done}
            justFinished={practiceJustFinished}
            onSkip={openDashboard}
          />
        }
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
        settings={settings}
        profiles={profiles}
        readRecord={readRecord}
        resume={resume}
        onDashboard={() => {
          // Saved before leaving, so leaving straight away never loses the step.
          void finish('set').then(openDashboard);
        }}
      />
    );
  }
  if (current !== undefined) return plainStep(current);
  const kind = connecting(hash) ?? '';
  // Each connect page is a way in from the AI step, so connecting there finishes the step and
  // goes back to it, where the card shows what's connected. A connect page's connection is named
  // for its provider.
  const backToAi = () => {
    const connected = PROVIDER_KINDS.find((each) => each === kind);
    if (visit === undefined && connected !== undefined) {
      writes.keep(totals.countOnce(`AI connected: ${connected}`));
    }
    setFreshAi([kind]);
    if (!done.includes('ai')) setAiJustFinished(true);
    readWithAi();
    void finish('ai').then(() => {
      location.assign(addressOf('ai'));
    });
  };
  const step = isKeyKind(kind) ? (
    <ConnectKey key={kind} kind={kind} connections={connections} onDone={backToAi} />
  ) : isServerKind(kind) ? (
    <ConnectServer key={kind} kind={kind} connections={connections} onDone={backToAi} />
  ) : undefined;
  if (step) {
    return (
      <div className={styles['page']}>
        <header className={styles['header']}>
          <PanelLogo />
        </header>
        <main className={styles['panel']}>
          <p className={styles['eyebrow']}>Your AI</p>
          {step}
        </main>
      </div>
    );
  }
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <PanelLogo />
      </header>
      <main className={styles['panel']}>
        <h1 className={styles['title']}>This step isn’t here.</h1>
        <p className={styles['lead']}>
          The address may be from an older fillfree. The dashboard has everything.
        </p>
        <div className={styles['actions']}>
          <Button variant="secondary" onPress={openDashboard}>
            Open the dashboard
          </Button>
        </div>
      </main>
    </div>
  );
}
