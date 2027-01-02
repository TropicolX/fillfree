import { useContext, useEffect, useId, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import type { AskStep } from '../../questions/prepare/prepare';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { MoreMenu } from '../../ui/components/Menu';
import moment from '../../ui/components/moment.module.css';
import { Pills } from '../../ui/components/Pills';
import type { Speech } from '../../ui/components/SayIt';
import { Skeleton } from '../../ui/components/Skeleton';
import { TickPills } from '../../ui/components/TickPills';
import type { TappedStep } from '../../writing/tapped/tapped';
import { ComesIn, type Way } from './ComesIn';
import { OwnLine } from './OwnLine';
import { Taken } from './Taken';
import {
  givenSteps,
  isGiven,
  NOTHING_GIVEN,
  saidAt,
  tapOn,
  withGiven,
  type BegunSteps,
  type Given,
} from './tap-steps';
import story from './story-card.module.css';
import styles from './tap-steps.module.css';

/** The last choice of a step that takes one: none of them is it, so it's their own words. */
const NONE = 'none';

/** The widths of what's drawn while a step is on its way: plain choices first, then scenes. */
const SHORT_ONES = ['long', 'full', 'long', 'medium'] as const;
const SCENES = ['medium', 'long', 'medium'] as const;

/** Said where the way on is pressed with nothing to go on with. */
const TAP_FIRST = 'Tap one, or write a line.';

/**
 * A question to answer in writing, asked in taps (SPEC 4.14; DESIGN 6, "Two steps for a written
 * question"): how they do it, as many choices as are true, then one thing that happened, which
 * writes the answer as it's tapped. Their AI made the choices ready from the question, the job and
 * their resume, and while it still is, the card is there with room for them. The first step is there
 * to tap as soon as it's ready, with the second still on its way. Their own words are a line under
 * the choices all along, and count for more than a tap.
 */
export function TapSteps({
  question,
  hint,
  steps,
  isMore = false,
  begun,
  onBegun,
  failed = false,
  onRead,
  onDone,
  onSkip,
  onType,
  notAsked,
  onNotAsked,
  takeFocus = false,
  speech,
}: {
  /** The form's own words, and what it says under them. */
  question: string;
  hint: string;
  /** What it asks: none while their AI is still making it ready. */
  steps: readonly AskStep[] | undefined;
  /** Whether another step may be on its way still. */
  isMore?: boolean;
  /** The card as they left it, where it's back. */
  begun?: BegunSteps | undefined;
  onBegun?: (begun: BegunSteps) => void;
  /** Whether the answer asked for from it didn't come: it's theirs to ask for again. */
  failed?: boolean;
  /** Has their AI read the question, as the card of an optional one shows. */
  onRead?: (() => void) | undefined;
  /** What they gave, to write the answer from. */
  onDone: (given: TappedStep[]) => void;
  /** Leaves the question to be answered on the page. */
  onSkip: () => void;
  /** To the question's own card, which has what they'd typed here in its box. */
  onType: () => void;
  /** The menu's way to stop questions of its kind, where there's one. */
  notAsked?: string | undefined;
  onNotAsked?: (() => void) | undefined;
  takeFocus?: boolean;
  speech?: Speech | undefined;
}) {
  const title = useId();
  const asked = useId();
  const prompt = useId();
  const [given, setGiven] = useState<readonly Given[]>(begun?.given ?? []);
  // Back at a card, it's at a step there is: one that never came isn't waited for again.
  const [at, setAt] = useState(() => {
    const left = begun?.at ?? 0;
    return steps === undefined || isMore ? left : Math.max(Math.min(left, steps.length - 1), 0);
  });
  const [way, setWay] = useState<Way>();
  const [done, setDone] = useState(false);
  const [early, setEarly] = useState(false);
  const count = steps?.length ?? 0;
  const step = steps?.[at];
  const isHere = step !== undefined;
  const isComing = !isHere && (steps === undefined || isMore);
  const isLast = !isHere || (at === count - 1 && !isMore);
  const now = given[at] ?? NOTHING_GIVEN;
  // Only the line for their own words, where no choice was it, or where they'd begun to write before
  // there were any: nothing comes in over what they're writing.
  const [isOwn, setIsOwn] = useState(false);
  // Whether the step they're at came while they waited for it, and so comes in by itself.
  const [isLate, setIsLate] = useState(false);
  const [was, setWas] = useState({ at, isHere });
  if (was.at !== at || was.isHere !== isHere) {
    const came = isHere && was.at === at;
    setWas({ at, isHere });
    setIsLate(came);
    if (came && now.typed.trim() !== '') setIsOwn(true);
  }
  // They went on to a step that never came: what they gave before it is what there is, unless
  // they're writing something here, which is then all there is to see.
  const ends = !isHere && !isComing && !isGiven(now);
  const isAlone = isOwn || (!isHere && !isComing && !ends);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLTextAreaElement>(null);
  const shownAt = useContext(ShownAt);
  useEffect(() => {
    if (takeFocus) heading.current?.focus();
  }, [takeFocus]);
  useEffect(() => {
    onRead?.();
  }, [onRead]);
  const keeps = useRef(onBegun);
  useEffect(() => {
    keeps.current = onBegun;
  }, [onBegun]);
  useEffect(() => {
    keeps.current?.({ given, at });
  }, [given, at]);

  // What's shown takes the keyboard as it comes, once they've moved on from the first: what they
  // tapped there before, else its first choice, or the line, where it's all there is. One still on
  // its way has its line saying so take it, and hands it on, unless they've gone elsewhere since.
  const leads = isOwn ? 'textarea' : isHere ? '[role="group"] button' : '[role="status"]';
  const shown = `${String(at)} ${leads}`;
  const last = useRef({ at, shown, waits: false });
  useEffect(() => {
    const before = last.current;
    if (before.shown === shown) return;
    const isLost = before.waits && document.activeElement === document.body;
    const came = before.at === at && before.shown.endsWith('[role="status"]');
    last.current = { at, shown, waits: !came && leads === '[role="status"]' };
    if (came && !isLost) return;
    const find = (which: string) => body.current?.querySelector<HTMLElement>(which);
    (find('[data-picked], [data-selected]') ?? find(leads))?.focus();
  }, [at, shown, leads]);

  const goTo = (next: number, going: Way) => {
    setEarly(false);
    setIsOwn(false);
    setWay(going);
    setAt(next);
  };

  /** Hands on all they gave: to be written from, or to the question's own card where it's nothing. */
  const finish = (all: readonly Given[]) => {
    const told = givenSteps(question, steps ?? [], all);
    if (told === undefined) onType();
    else onDone(told);
  };
  const finishes = useRef<() => void>(undefined);
  useEffect(() => {
    finishes.current = () => {
      finish(given);
    };
  });
  useEffect(() => {
    if (ends) finishes.current?.();
  }, [ends]);

  /** Goes on from this step with what's now given: to the next, or to the answer. */
  const onward = (all: readonly Given[]) => {
    setGiven(all);
    if (!isLast) {
      goTo(at + 1, 'onward');
      return;
    }
    setDone(true);
    // Said here too: the card's gone as it's handed on, before what's given last is kept above.
    onBegun?.({ given: all, at });
    finish(all);
  };

  // The answer didn't come, and what it was to be written from is still here to ask with again.
  const isAgain = failed && isLast && given.some(isGiven);
  const goOn = () => {
    if (isGiven(now) || isAgain) onward(withGiven(given, at, now));
    else if (isHere) setEarly(true);
  };
  const tap = (name: string) => {
    if (step === undefined) return;
    setEarly(false);
    const next = withGiven(given, at, tapOn(step, now, name));
    if (step.many) setGiven(next);
    else onward(next);
  };

  const isMany = step?.many === true;
  // One choice goes on as it's tapped. The button's there for several, for their own words, for a
  // step they're back at, and to ask again for an answer that didn't come.
  const hasButton = isMany || isGiven(now) || isAgain;
  return (
    <section
      className={card['card']}
      aria-labelledby={`${title} ${asked}`}
      data-ground="attention"
      inert={done || ends}
    >
      <div className={card['head']}>
        <ForYou id={title} />
        {count > 1 && <p className={story['count']}>{`${String(at + 1)} of ${String(count)}`}</p>}
        <MoreMenu
          label="More for this question"
          items={[
            { id: 'type', label: 'I’ll write the answer myself' },
            ...(notAsked === undefined ? [] : [{ id: 'not', label: notAsked }]),
          ]}
          onAction={(id) => {
            setDone(true);
            if (id === 'type') onType();
            else onNotAsked?.();
          }}
        />
      </div>
      <Asked id={asked} heading={heading} answered={at > 0}>
        {question}
      </Asked>
      {at === 0 && hint !== '' && <p className={styles['hint']}>{hint}</p>}
      {at > 0 && steps !== undefined && (
        <Taken
          label="Your answer so far"
          steps={steps.slice(0, at).map((each, index) => ({
            id: index,
            prompt: each.prompt,
            words: saidAt(given[index]),
          }))}
          onGoTo={(index) => {
            goTo(index, 'back');
          }}
        />
      )}
      <ComesIn ref={body} key={at} way={way} data-leads={at > 0 || undefined}>
        {(isComing || ends) && (
          <>
            <p role="status" tabIndex={-1} className={story['hint']}>
              {at === 0 ? 'Working out what to ask you…' : 'Working out what to ask next…'}
            </p>
            <div className={styles['coming']} data-scenes={at > 0 || undefined} aria-hidden="true">
              {(at === 0 ? SHORT_ONES : SCENES).map((width, index) => (
                <div key={index} className={styles['row']}>
                  <Skeleton width={width} />
                </div>
              ))}
            </div>
          </>
        )}
        {isHere && (
          <div className={`${styles['ask'] ?? ''} ${isLate ? (moment['in'] ?? '') : ''}`}>
            <p id={prompt} className={`${story['prompt'] ?? ''} ${styles['prompt'] ?? ''}`}>
              {step.prompt}
            </p>
            {isMany && !isOwn && <p className={styles['all']}>Tap all that’s true.</p>}
            {isOwn ? null : isMany ? (
              <TickPills
                choices={step.choices.map(({ name }) => ({ id: name, words: name }))}
                labelledBy={prompt}
                ticked={now.tapped}
                sentences
                onToggle={tap}
              />
            ) : (
              <Pills
                choices={[
                  ...step.choices.map(({ name, scene }) => ({
                    id: name,
                    words: name,
                    ...(scene === undefined ? {} : { more: scene }),
                  })),
                  { id: NONE, words: 'None of these', isQuiet: true },
                ]}
                labelledBy={prompt}
                sentences
                picked={now.tapped[0]}
                holds
                onPick={(id) => {
                  if (id !== NONE) {
                    tap(id);
                    return;
                  }
                  setGiven(withGiven(given, at, { ...now, tapped: [] }));
                  setIsOwn(true);
                }}
              />
            )}
          </div>
        )}
        <OwnLine
          line={line}
          words={now.typed}
          label={`${step?.prompt ?? question} In your own words`}
          placeholder={
            isAlone
              ? 'Tell it like you’d tell a friend'
              : isMany
                ? 'Anything else? Say it your way'
                : 'Or say it your way'
          }
          isOpen={isAlone}
          isDisabled={done}
          speech={speech}
          onWords={(typed) => {
            setEarly(false);
            setGiven(withGiven(given, at, { ...now, typed }));
          }}
          onSend={goOn}
        />
        {early ? (
          <p role="alert" className={styles['error']}>
            {TAP_FIRST}
          </p>
        ) : (
          failed &&
          isLast && (
            <Failure error={ERRORS.draftUnwritten} className={styles['error']} {...shownAt} />
          )
        )}
        <div className={story['ways']} {...(hasButton ? {} : { 'data-links': true })}>
          {hasButton && (
            <Button variant="primary" onPress={goOn}>
              {isLast ? 'Write it' : 'Next'}
            </Button>
          )}
          <Button
            variant="link"
            onPress={() => {
              // Nothing asked yet, so it's the question that's passed.
              if (!isHere && at === 0) {
                setDone(true);
                onSkip();
              } else onward(withGiven(given, at, NOTHING_GIVEN));
            }}
          >
            Skip
          </Button>
          {isOwn && (
            <Button
              variant="link"
              onPress={() => {
                setIsOwn(false);
              }}
            >
              Show the choices
            </Button>
          )}
        </div>
      </ComesIn>
    </section>
  );
}
