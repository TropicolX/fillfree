import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { BankRepository } from '../../bank/repository';
import type { Answers, Step } from '../../engine/plan';
import { sectionsOf, type RunPhase } from '../../engine/sections';
import { withTheirs } from '../panel/sections-left';
import { fill } from '../../page/fill/fill';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { fillPace } from '../../ui/components/moment';
import { Fold, send } from '../../ui/components/Plane';
import { answersOf } from '../answers';
import { PRACTICE_EMPLOYER, PRACTICE_POSTING, practiceJob } from './practice';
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

/**
 * Scrolls the page until the question the card asks and the panel holding the card are both whole in
 * the window: on a form longer than the window the one is past the fold, and the card's own buttons
 * may be too.
 */
function bringIn(question: Element, panel: Element) {
  const { top, bottom } = question.getBoundingClientRect();
  const past = Math.max(bottom, panel.getBoundingClientRect().bottom) + CLEAR - innerHeight;
  const by = past > 0 ? past : Math.min(0, top - UNDER_LABEL);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (by !== 0) scrollBy({ top: by, behavior: still ? 'auto' : 'smooth' });
}

/** Empties a control as a person would, so the form hears it. */
function empty(control: Control) {
  control.value = '';
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The form as the engine plans it now, and the control its why question is, for the card's ring. */
function planOf(shown: HTMLFormElement, read: Answers) {
  const { ids, steps } = planPractice(shown, read);
  const why = steps.find(isWhy);
  return { steps, whyControl: why === undefined ? undefined : ids.elementOf(why.field.id)?.id };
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
 * job the person does, a sheet on setup's desk, with fillfree's side panel beside it. "Fill it" runs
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
  // What code can fill, read from the form once it's on the page and before it's painted, so the
  // panel arrives with it.
  useLayoutEffect(() => {
    if (answers === undefined || form.current === null) return;
    const { steps, whyControl: control } = planOf(form.current, answers);
    setPlanned(steps);
    setWhyControl(control);
    setRun(before(steps, answers));
  }, [answers]);
  const replan = () => {
    if (answers === undefined || form.current === null) return;
    const { steps, whyControl: control } = planOf(form.current, answers);
    setPlanned(steps);
    setWhyControl(control);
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
      // Its button has gone, so focus goes where the person goes next: the why card when that's
      // first, else the first field left, else the form's own button.
      const after = planPractice(shown, answers);
      const first = after.steps.find((step) => step.by !== 'nobody');
      if (first !== undefined && isWhy(first)) {
        setCardFocus(true);
        return;
      }
      const next = firstYours ?? shown.querySelector('[type="submit"]');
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
    const { steps, whyControl: control } = planOf(shown, answers);
    setPlanned(steps);
    setWhyControl(control);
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
        (next === undefined ? undefined : after.ids.elementOf(next.field.id)) ??
        shown.querySelector('[type="submit"]');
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
  const asking = answered?.question ?? why?.field.label;
  const left = planned.filter((step) => step.by !== 'nobody').length;
  const job = answers === undefined ? undefined : practiceJob(answers.profile);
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
      isHeld
      deskAs="part"
      desk={
        job !== undefined && (
          <div className={styles['sheet']}>
            <PracticeForm
              ref={form}
              job={job}
              filled={filled}
              writing={writing}
              asked={asked}
              onInput={replan}
              onSubmit={submit}
            />
            <Fold ref={fold} />
          </div>
        )
      }
    >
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
