import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { BankRepository } from '../../bank/repository';
import type { Answers, Step } from '../../engine/plan';
import { sectionsOf, type RunPhase } from '../../engine/sections';
import { withTheirs } from '../panel/sections-left';
import { fill } from '../../page/fill/fill';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { fillPace } from '../../ui/components/moment';
import { useLongWait } from '../../ui/components/long-wait';
import { Fold, send } from '../../ui/components/Plane';
import { Waiting } from '../../ui/components/Waiting';
import { answersOf } from '../answers';
import desk from './desk.module.css';
import { OwnPaper } from './OwnPaper';
import { PRACTICE_EMPLOYER, PRACTICE_POSTING, practiceJob, SUBMIT } from './practice';
import { narrate, type Filled } from './narrate';
import { secondsBetween, sentRows, type PracticeOutcome } from './practice-done';
import { fillable, fillPractice, planPractice } from './practice-run';
import { PracticeForm } from './PracticeForm';
import { PracticePanel, type PracticeRun } from './PracticePanel';
import { StepPage } from './StepPage';
import { useSpeech } from '../../ui/components/use-speech';
import { clockTime } from '../clock';
import { whichBrowser } from './pin-words';
import { sentenceOf } from './why';
import { draftWords, historyOf, type WhyDraft, type WhyRequest } from './why-draft';
import { WhyCard, type WhyAnswer } from './WhyCard';
import styles from './practice-step.module.css';

interface Sources {
  settings: Pick<SettingsRepository, 'get'>;
  profiles: Pick<ProfilesRepository, 'get' | 'list'>;
  bank: Pick<BankRepository, 'standingAnswers' | 'saveNextRole'>;
}

/** The open question the why card answers: a long answer, left for a model to write. */
const isWhy = (step: Step) => step.by === 'model' && step.field.kind === 'longText';

/** The kinds of control a practice form has. */
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const isControl = (element: Element | null): element is Control =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLTextAreaElement ||
  element instanceof HTMLSelectElement;

/** The form's own button. */
const submitOf = (form: HTMLFormElement | null) =>
  form?.querySelector<HTMLElement>('[type="submit"]') ?? null;

/** A control words are typed in, a letter at a time. */
const isWritten = (element: EventTarget) =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;

/** How much bigger than a small application's plane a whole form's is. */
const PLANE = 2;

/**
 * The form folds into a plane and goes, from the middle of what's seen of it: it can be taller than
 * the window.
 */
function sendOff(form: HTMLFormElement, fold: HTMLElement): Promise<void> {
  const { top, bottom } = form.getBoundingClientRect();
  const middle = (Math.max(top, 0) + Math.min(bottom, innerHeight)) / 2 - top;
  fold.style.top = `${String(middle - fold.offsetHeight / 2)}px`;
  return send(form, fold, { size: PLANE });
}

/** How far what's brought into view keeps from the window's foot, and from its top. */
const CLEAR = 24;
const UNDER_LABEL = 48;

/** How long after a letter typed they've paused, in milliseconds. */
const PAUSE = 1_000;

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls the page down by so much, or back up by less than nothing. */
const scrollOn = (by: number) => {
  if (by !== 0) scrollBy({ top: by, behavior: isStill() ? 'auto' : 'smooth' });
};

/** Whether the panel is over the form, in one column, not beside it. */
const isOver = (panel: Element, form: Element) =>
  panel.getBoundingClientRect().left < form.getBoundingClientRect().right;

/**
 * Scrolls the page to the form as it starts to fill, as far as shows the most of it, so what it
 * fills is seen filling. Not where the panel is over it, in one column: that would take “Stop” away.
 */
function goTo(form: Element, panel: Element) {
  if (isOver(panel, form)) return;
  const { top, bottom } = form.getBoundingClientRect();
  scrollOn(Math.max(0, Math.min(top - CLEAR, bottom + CLEAR - innerHeight)));
}

/**
 * Brings what's theirs to do next into view: to the middle of the window, as on a real form, or
 * only as far as shows it where they're writing in another field, which stays where it is. Already
 * in view, it stays put: they may be pressing it, and a button that moves under a press misses it.
 */
function showTurn(next: Element) {
  const { top, bottom } = next.getBoundingClientRect();
  if (top >= CLEAR && bottom <= innerHeight - CLEAR) return;
  const at = document.activeElement;
  const isWriting = at !== next && at !== null && isWritten(at);
  next.scrollIntoView({
    block: isWriting ? 'nearest' : 'center',
    behavior: isStill() ? 'auto' : 'smooth',
  });
}

/**
 * Scrolls the page until the question the card asks and the panel holding the card are both whole in
 * the window: on a form longer than the window the one is past the fold, and the card's own buttons
 * may be too. In one column they're too far apart to both show, and it's the card that asks.
 */
function bringIn(question: Element, panel: Element) {
  const card = panel.getBoundingClientRect();
  const { top, bottom } = question.getBoundingClientRect();
  if (isOver(panel, question)) {
    scrollOn(Math.min(card.top - CLEAR, Math.max(0, card.bottom + CLEAR - innerHeight)));
    return;
  }
  const past = Math.max(bottom, card.bottom) + CLEAR - innerHeight;
  scrollOn(past > 0 ? past : Math.min(0, top - UNDER_LABEL));
}

/** Empties a control as a person would, so the form hears it. */
function empty(control: Control) {
  control.value = '';
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * The form as the engine plans it now, and the IDs of the controls to ring on it: the one its why
 * question is, and the first one left empty.
 */
function planOf(shown: HTMLFormElement, read: Answers) {
  const { ids, steps } = planPractice(shown, read);
  const controlOf = (step: Step | undefined) =>
    step === undefined ? undefined : ids.elementOf(step.field.id)?.id;
  return {
    steps,
    whyControl: controlOf(steps.find(isWhy)),
    firstLeft: controlOf(steps.find((step) => step.by !== 'nobody')),
  };
}

/** Where the form stands before a run: what code can fill of it, if anything. */
const before = (steps: readonly Step[], read: Answers): PracticeRun => {
  const count = fillable(steps);
  if (read.profileUnread === true) return { state: 'unread' };
  return count === 0
    ? { state: 'empty' }
    : { state: 'ready', fillable: count, total: steps.length };
};

/**
 * "watch it work." (SPEC 4.1, step 7): the practice run, a made-up employer's application for the
 * job the person does, with fillfree's side panel at its right, where the browser has it. "Fill it" runs
 * the real engine on it with what the person has told fillfree; submitted, it folds into a plane and
 * goes. It all shows once what they've told is read, so the job title and the panel's count never
 * change under them.
 */
export function PracticeStep({
  bar,
  settings,
  profiles,
  bank,
  onSubmit,
  onAddResume,
  draftWhy,
}: Sources & {
  bar: ReactNode;
  /** The practice application was submitted. */
  onSubmit: (outcome: PracticeOutcome) => void;
  /** With nothing to fill the form with, the person goes to add their resume. */
  onAddResume: () => void;
  /**
   * The person's AI writing the why card's draft, if one can (SPEC 4.1, step 7); nothing when none
   * is connected, and it rejects where it fails: the card's own sentence stands either way.
   */
  draftWhy?: (request: WhyRequest, signal: AbortSignal) => Promise<WhyDraft | undefined>;
}) {
  const [answers, setAnswers] = useState<Answers>();
  const [run, setRun] = useState<PracticeRun>();
  // The form as the engine plans it now, planned again whenever anything in it changes.
  const [planned, setPlanned] = useState<readonly Step[]>([]);
  const [whyControl, setWhyControl] = useState<string>();
  const [firstLeft, setFirstLeft] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const panel = useRef<HTMLElement>(null);
  const fold = useRef<HTMLDivElement>(null);
  const isSent = useRef(false);
  // The controls filled on this visit, each shown filling as it's added.
  const [filled, setFilled] = useState<ReadonlySet<string>>(new Set());
  // The field being written now, which alone has fillfree's ring (DESIGN 7).
  const [writing, setWriting] = useState<string>();
  // What fillfree put in each of them, so an undo takes out only what's still as it left it.
  const putIn = useRef(new Map<string, string>());
  const remember = (element: Element) => {
    if (isControl(element)) putIn.current.set(element.id, element.value);
  };
  const running = useRef(false);
  const stopping = useRef(false);
  // What was filled on this visit, for the panel's log.
  const [log, setLog] = useState<readonly Filled[]>([]);
  // The why card takes focus as it arrives when it's the first thing left for the person.
  const [cardFocus, setCardFocus] = useState(false);
  // The why card's question once it's answered: the card stays to say the answer was saved.
  const [answered, setAnswered] = useState<{ question: string; saved?: boolean | 'form' }>();
  // They'd rather type the answer into the form themselves: the card stays away for the visit.
  const [skipped, setSkipped] = useState(false);
  // How many times the card has asked, so each new asking starts afresh.
  const [asks, setAsks] = useState(0);
  // Where this browser would hear the person, for the why card's spoken line, and their yes to that,
  // kept for the visit: a card that asks again doesn't ask again.
  const speech = useSpeech(whichBrowser());
  // When "Fill it" was first pressed, and the fields filled from each source, each once: one cleared
  // and filled again by "Fill the rest" is still one field.
  const startedAt = useRef<number>(undefined);
  const counts = useRef({
    profile: new Set<string>(),
    saved: new Set<string>(),
    job: new Set<string>(),
  });
  /** Fields filled on this visit, across runs, a stop and "Fill the rest" included. */
  const filledSoFar = () =>
    counts.current.profile.size + counts.current.saved.size + counts.current.job.size;
  // Leaving the step stops the run.
  useEffect(
    () => () => {
      stopping.current = true;
    },
    [],
  );
  useEffect(() => {
    let shown = true;
    void answersOf({ settings, profiles, bank }).then((read) => {
      if (shown) setAnswers(read);
    });
    return () => {
      shown = false;
    };
  }, [settings, profiles, bank]);
  const planAgain = (shown: HTMLFormElement, read: Answers) => {
    const now = planOf(shown, read);
    setPlanned(now.steps);
    setWhyControl(now.whyControl);
    setFirstLeft(now.firstLeft);
    return now.steps;
  };
  // What code can fill, read from the form once it's on the page and before it's painted, so the
  // panel arrives with it.
  useLayoutEffect(() => {
    if (answers === undefined || form.current === null) return;
    const steps = planAgain(form.current, answers);
    setRun(before(steps, answers));
  }, [answers]);
  const replan = () => {
    if (answers === undefined || form.current === null) return;
    const steps = planAgain(form.current, answers);
    // The card takes focus once, as it arrives; after that the person is working in the form, and
    // a card that comes back (its field emptied) leaves focus where they are.
    setCardFocus(false);
    // Its answer taken out of the form, the card asks again, afresh; answering again replaces what
    // was saved.
    if (answered !== undefined && steps.some(isWhy)) {
      setAnswered(undefined);
      setAsks((count) => count + 1);
    }
    // Before the run, the count follows what the person types first.
    const count = fillable(steps);
    setRun((now) =>
      now?.state === 'ready' && count > 0 ? { ...now, fillable: count, total: steps.length } : now,
    );
  };
  const phase: RunPhase =
    run?.state === 'filling'
      ? 'filling'
      : run?.state === 'stopped'
        ? 'stopped'
        : run?.state === 'filled'
          ? 'finished'
          : 'ready';
  // What a run fills, code's fields, until each is done, a stopped run's rest too: the rest of
  // what's left is the person's (DESIGN 7, "The form's steps carry its progress").
  const byCode = new Set(
    run?.state === 'filled'
      ? []
      : planned.filter((step) => step.by === 'code').map((step) => step.field.id),
  );
  const fillIt = () => {
    const shown = form.current;
    if (shown === null || answers === undefined || running.current) return;
    running.current = true;
    stopping.current = false;
    startedAt.current ??= performance.now();
    if (panel.current !== null) goTo(shown, panel.current);
    const fieldsOn = planned.length;
    setRun({ state: 'filling', at: filledSoFar() + 1, total: fieldsOn });
    void fillPractice(shown, answers, {
      pace: fillPace(),
      onFilling: (element) => {
        setWriting(element.id);
        setRun({ state: 'filling', at: filledSoFar() + 1, total: fieldsOn });
      },
      onFilled: (element, step) => {
        remember(element);
        setFilled((ids) => new Set(ids).add(element.id));
        if (step.by === 'code') {
          const at = new Date();
          setLog((now) => [...now, { topic: step.topic, from: step.from, at }]);
          counts.current[step.from].add(element.id);
        }
      },
      stopped: () => stopping.current,
    }).then(({ firstYours, stopped, total, yours }) => {
      running.current = false;
      setWriting(undefined);
      const sum = filledSoFar();
      if (stopped) {
        setRun({ state: 'stopped', filled: sum, total });
        return;
      }
      setRun({ state: 'filled', filled: sum, total, yours });
      // Its button has gone, so focus goes where the person goes next: the card where one asks, else
      // the first field left, else the form's own button.
      if (planPractice(shown, answers).steps.some(isWhy)) {
        setCardFocus(true);
        return;
      }
      const next = firstYours ?? submitOf(shown);
      if (next instanceof HTMLElement) next.focus();
    });
  };
  // Undoing the fill: each field still holding what fillfree put in is emptied, and one the person
  // changed since is theirs, so it stays. The run starts again from the top, the card and the
  // counts with it.
  const undoFill = () => {
    const shown = form.current;
    if (shown === null || answers === undefined || running.current) return;
    for (const [id, value] of putIn.current) {
      const control = shown.ownerDocument.getElementById(id);
      if (isControl(control) && control.value === value) empty(control);
    }
    putIn.current.clear();
    setFilled(new Set());
    setLog([]);
    counts.current = { profile: new Set(), saved: new Set(), job: new Set() };
    startedAt.current = undefined;
    setAnswered(undefined);
    setSkipped(false);
    setCardFocus(false);
    setAsks((count) => count + 1);
    const steps = planAgain(shown, answers);
    setRun(before(steps, answers));
  };
  // The why card's answer goes in as fillfree puts in any other: the real fill, with its ring.
  const putWhy = ({ words, keep, taps, edited }: WhyAnswer) => {
    const shown = form.current;
    if (shown === null || answers === undefined) return;
    const { ids, steps } = planPractice(shown, answers);
    const why = steps.find(isWhy);
    if (why === undefined) return;
    const question = why.field.label;
    setAnswered({ question });
    void fill(why.field, { kind: 'text', text: words, sure: true }, ids).then((result) => {
      if (!result.done) {
        setAnswered(undefined);
        return;
      }
      const element = ids.elementOf(why.field.id);
      if (element !== undefined) {
        remember(element);
        setFilled((now) => new Set(now).add(element.id));
      }
      // Saved as what they want next, for the profile in use (SPEC 4.14's why shelf); with only this
      // job's line left, it's in the form and nothing of theirs is kept. Either way focus moves on
      // below.
      if (keep === undefined) {
        setAnswered({ question, saved: 'form' });
      } else {
        void bank
          .saveNextRole({
            profileId: answers.profile?.id ?? null,
            words: keep,
            taps,
            source: edited ? 'edited-draft' : 'typed',
          })
          .then(
            () => {
              setAnswered({ question, saved: true });
            },
            () => {
              setAnswered({ question, saved: false });
            },
          );
      }
      // The card has done its asking, so focus goes on to what's left.
      const after = planPractice(shown, answers);
      const next = after.steps.find((step) => step.by !== 'nobody');
      const target =
        (next === undefined ? undefined : after.ids.elementOf(next.field.id)) ?? submitOf(shown);
      if (target instanceof HTMLElement) target.focus();
    });
  };
  const why = run?.state === 'filled' && !skipped ? planned.find(isWhy) : undefined;
  // The question the card asks is ringed in the form while it asks, as the reference rings it.
  const asked = why !== undefined && answered === undefined ? whyControl : undefined;
  useEffect(() => {
    const question = asked === undefined ? null : document.getElementById(asked);
    if (question !== null && panel.current !== null) bringIn(question, panel.current);
  }, [asked]);
  // Then what's theirs to do next, as a real form has it (DESIGN 7, "The way on"): a field still
  // empty, and with none, the form's own button, which fillfree never presses. It waits for a card
  // that asks, and for an answer on its way in.
  const isGoingIn = answered !== undefined && answered.saved === undefined;
  const next =
    run?.state !== 'filled' || asked !== undefined || isGoingIn ? undefined : (firstLeft ?? SUBMIT);
  // While they type, the mark stays where it is: it goes on once they pause, or leave the field.
  const [turn, setTurn] = useState(next);
  const [typing, setTyping] = useState(false);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  if (!typing && turn !== next) setTurn(next);
  useEffect(() => {
    const shown = form.current;
    if (!typing || shown === null) return;
    // On to the form's own button, they're pressing it: nothing moves till that's over.
    const left = ({ relatedTarget }: FocusEvent) => {
      if (relatedTarget !== submitOf(shown)) setTyping(false);
    };
    shown.addEventListener('focusout', left);
    return () => {
      shown.removeEventListener('focusout', left);
      clearTimeout(pause.current);
    };
  }, [typing]);
  useEffect(() => {
    if (turn === undefined) return;
    const shown = turn === SUBMIT ? submitOf(form.current) : document.getElementById(turn);
    if (shown) showTurn(shown);
  }, [turn]);
  const asking = answered?.question ?? why?.field.label;
  const left = planned.filter((step) => step.by !== 'nobody').length;
  const job = answers === undefined ? undefined : practiceJob(answers.profile);
  const isLong = useLongWait(job === undefined);
  const submit = () => {
    const shown = form.current;
    if (shown === null || job === undefined || isSent.current) return;
    isSent.current = true;
    const started = startedAt.current;
    const outcome = {
      seconds: started === undefined ? undefined : secondsBetween(started, performance.now()),
      filled: filledSoFar(),
      fromYou: answered?.saved === true ? 1 : 0,
      sent: { job, rows: sentRows(shown) },
    };
    const gone = fold.current === null ? Promise.resolve() : sendOff(shown, fold.current);
    void gone.then(() => {
      onSubmit(outcome);
    });
  };
  return (
    <StepPage
      bar={bar}
      title="watch it work."
      deskAs="page"
      desk={
        job === undefined ? (
          isLong && <OwnPaper className={desk['own']} isComing isStill />
        ) : (
          <div className={styles['sheet']}>
            <PracticeForm
              ref={form}
              job={job}
              filled={filled}
              writing={writing}
              asked={asked}
              turn={turn}
              onInput={(event) => {
                // Theirs, a letter at a time: fillfree's own fills aren't.
                if (event.isTrusted && event.target !== null && isWritten(event.target)) {
                  clearTimeout(pause.current);
                  setTyping(true);
                  pause.current = setTimeout(() => {
                    setTyping(false);
                  }, PAUSE);
                }
                replan();
              }}
              onSubmit={submit}
            />
            <Fold ref={fold} />
          </div>
        )
      }
    >
      {job === undefined && <Waiting>Getting the form ready</Waiting>}
      {job !== undefined && run !== undefined && (
        <PracticePanel
          ref={panel}
          job={job}
          // What's left is counted as it stands: an answer given in the card or the form counts.
          run={run.state === 'filled' ? { ...run, yours: left } : run}
          // The steps mark where the card asks, while it asks. Once its answer is in, the card
          // stays only to say it was saved, and the steps follow what's left.
          sections={
            phase === 'ready'
              ? withTheirs(sectionsOf(planned, phase, why?.topic, byCode))
              : sectionsOf(planned, phase, why?.topic, byCode)
          }
          card={
            asking === undefined ? undefined : (
              <WhyCard
                key={asks}
                question={asking}
                speech={speech}
                write={
                  draftWhy &&
                  (async (taps, line, signal) => {
                    // Their work and the job, so the answer can say where a want comes from.
                    const byAi = await draftWhy(
                      {
                        taps,
                        line,
                        history:
                          answers?.profile === undefined
                            ? undefined
                            : historyOf(answers.profile.experience),
                        job,
                        company: PRACTICE_EMPLOYER,
                        posting: PRACTICE_POSTING,
                      },
                      signal,
                    );
                    return byAi === undefined
                      ? { words: sentenceOf(taps, line), by: 'taps' }
                      : { words: draftWords(byAi), by: 'ai', forJob: byAi.forJob };
                  })
                }
                takeFocus={cardFocus}
                saved={answered?.saved}
                onUse={putWhy}
                onSkip={() => {
                  setSkipped(true);
                  if (whyControl !== undefined) document.getElementById(whyControl)?.focus();
                }}
              />
            )
          }
          entries={narrate(log, clockTime)}
          onFill={fillIt}
          onStop={() => {
            stopping.current = true;
          }}
          onUndo={undoFill}
          onAddResume={onAddResume}
        />
      )}
    </StepPage>
  );
}
