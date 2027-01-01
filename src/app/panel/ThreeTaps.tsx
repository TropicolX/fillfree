import { useEffect, useId, useRef, useState } from 'react';
import { Button as PlainButton, Form } from 'react-aria-components';
import type { Steps, Where } from '../../bank/entry';
import { STEPS } from '../../bank/steps';
import type { Moment } from '../../questions/choices/suggested';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { LineBox } from '../../ui/components/LineBox';
import { MoreMenu } from '../../ui/components/Menu';
import { Pills } from '../../ui/components/Pills';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { ComesIn, type Way } from './ComesIn';
import { NOT_ASKED } from './not-asked';
import type { Wheres } from './story';
import {
  mayBeWhole,
  nothingYet,
  PROMPTS,
  nextStep,
  storyFrom,
  toldAlready,
  withStep,
  withoutStep,
  type Begun,
  type ChoicesAt,
  type StepName,
} from './three-taps';
import story from './story-card.module.css';
import styles from './three-taps.module.css';

/** The last pill: on the four shown, the quieter four, and on those, their own words. */
const ELSE = 'else';

/** What a step shows: its four choices, the four quieter ones, or only the line for their own. */
type View = 'first' | 'other' | 'own';

/** What their AI suggests where it suggests nothing. */
const NONE: readonly Moment[] = [];

/** Where something was, as its line says it. */
const atPlace = ({ kind, name }: Where) => (kind === 'job' ? `At ${name}` : name);

const check = (
  <svg className={story['check']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * A story told in three taps (SPEC 4.14; DESIGN 6, "Three taps"), for a "time when" question the
 * person has no story for: what it was about, what they did and how it ended, each from four
 * choices that fit their work and the question. "Something else" brings four quieter ones, and
 * their own words are a line under the taps at every step, typed or said, which a whole story can
 * be told in at once. What they've tapped stays over the step they're at, and is the way back.
 * Where it was isn't asked: it's the job they're in or had last, unless they say somewhere else.
 * What their AI suggests is for that job alone. Where it comes with the card up, the choices on
 * show stay as they are, and it's behind "Something else".
 */
export function ThreeTaps({
  question,
  places,
  begun,
  onBegun,
  choicesAt,
  theirs = NONE,
  writes,
  onDone,
  onSkip,
  onType,
  onNotAsked,
  takeFocus = false,
  speech,
}: {
  /** The form's own words, in their own case. */
  question: string;
  /** Where it could have been, and where it's taken to be until they say (`wheresFrom`). */
  places: Wheres;
  /** The card as they left it, where the panel had gone to another tab. */
  begun?: Begun | undefined;
  /** Each change to it, for it to be there again when they're back. */
  onBegun?: (begun: Begun) => void;
  choicesAt: ChoicesAt;
  /** What their AI suggests for where it's taken to be, once that's come. */
  theirs?: readonly Moment[];
  /** Whether their AI writes the answer from it: without one, it's what they tapped. */
  writes: boolean;
  /**
   * The story as they told it, to keep and answer with. The step it ended on stays on show, past
   * pressing, till the question's own card takes its place.
   */
  onDone: (steps: Steps, where: Where | undefined) => void;
  /** Passed with no story told. */
  onSkip: () => void;
  /** "I'll write the answer myself", with what they'd said in their own words, where they had. */
  onType: (steps: Steps | undefined, where: Where | undefined) => void;
  /** "Don't ask me for stories again", with the same; left out where it can't be turned off. */
  onNotAsked?: (steps: Steps | undefined, where: Where | undefined) => void;
  /** Whether its question takes the keyboard as it's shown, after a card just answered. */
  takeFocus?: boolean;
  speech?: Speech | undefined;
}) {
  const title = useId();
  const asked = useId();
  const prompt = useId();
  const [telling, setTelling] = useState(() => begun?.telling ?? nothingYet(question));
  const [at, setAt] = useState<StepName>(nextStep(telling) ?? 'started');
  const [way, setWay] = useState<Way>();
  const [view, setView] = useState<View>('first');
  const [placing, setPlacing] = useState(false);
  const [place, setPlace] = useState(begun === undefined ? places.first : begun.place);
  // What's in the line at each step, kept where a choice was tapped over it or they went elsewhere.
  const [typed, setTyped] = useState(begun?.typed ?? {});
  const [done, setDone] = useState(false);
  const [isLate] = useState(begun?.isLate ?? theirs.length === 0);
  // What their AI suggests as they last asked for other choices: none changes while it's on show.
  const [suggested, setSuggested] = useState(theirs);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus();
  }, [takeFocus]);
  const keeps = useRef(onBegun);
  useEffect(() => {
    keeps.current = onBegun;
  }, [onBegun]);
  useEffect(() => {
    keeps.current?.({ telling, typed, place, isLate });
  }, [telling, typed, place, isLate]);

  const words = typed[at] ?? '';
  const setWords = (said: string) => {
    setTyped({ ...typed, [at]: said });
  };
  const where = place === undefined ? undefined : places.whereOf(place);
  const about = telling.given.started?.words;
  const choicesFrom = (now: string | undefined) =>
    choicesAt({ where, about: now, theirs: place === places.first ? suggested : NONE, isLate });
  const choices = choicesFrom(about);
  const given = telling.given[at];
  const four = view === 'other' ? choices[at].other : choices[at].first;

  // What's shown takes the keyboard as it comes, once they've moved on from the first: what they
  // gave it, where they're back, else its first choice, or the line, where it's all there is.
  const shown = placing ? 'places' : `${at} ${view}`;
  const leads = !placing && (view === 'own' || given?.by === 'them') ? 'textarea' : '[role] button';
  const opened = useRef<string>(shown);
  useEffect(() => {
    if (opened.current === shown) return;
    opened.current = '';
    const find = (which: string) => body.current?.querySelector<HTMLElement>(which);
    (find('[data-picked]') ?? find(leads))?.focus();
  }, [shown, leads]);

  /** Shows a step, as it was answered where it was. */
  const goTo = (step: StepName, going: Way) => {
    const was = telling.given[step];
    const now = choices[step];
    setAt(step);
    setWay(going);
    setView(was?.by === 'tap' && !now.first.includes(was.words) ? 'other' : 'first');
  };

  /** The story's told: what there is of it is kept and written from. */
  const finish = (told: typeof telling) => {
    setDone(true);
    const steps = storyFrom(told);
    if (steps === undefined) onSkip();
    else onDone(steps, where);
  };

  /** Goes on with the story as it now is: to the next step asked, or its end. */
  const onward = (next: typeof telling) => {
    setTelling(next);
    const step = nextStep(next);
    if (step !== undefined) {
      setAt(step);
      setWay('onward');
      setView('first');
      return;
    }
    finish(next);
  };

  /** The story as it is with an answer to this step. */
  const having = (said: string, by: 'tap' | 'them') =>
    withStep(telling, at, { words: said, by }, choicesFrom);
  /** ... or with what's in the line, where there's anything: ending the story takes it in. */
  const havingLine = () => (words.trim() === '' ? telling : having(words.trim(), 'them'));

  const give = (said: string, by: 'tap' | 'them') => {
    onward(having(said, by));
  };

  const pick = (id: string) => {
    if (id !== ELSE) {
      const choice = four[Number(id)];
      if (choice !== undefined) give(choice, 'tap');
      return;
    }
    setWay('onward');
    setSuggested(theirs);
    setView(view === 'first' && choices[at].other.length > 0 ? 'other' : 'own');
  };

  const isWhole = mayBeWhole(telling);
  /**
   * "Skip": the step, or the card where nothing's told yet, as there's nothing to write from. A
   * step they've come back to is kept as it is, and where they've told it in their own words,
   * "That's the whole story" is its end.
   */
  const pass = () => {
    if (given !== undefined) onward(telling);
    else if (isWhole) finish(havingLine());
    else if (at === 'started') {
      setDone(true);
      onSkip();
    } else onward(withoutStep(telling, at));
  };

  /**
   * Leaves the card by its menu, for the question's own: what they'd said in their own words goes
   * with them, and taps alone don't.
   */
  const leave = (by: typeof onType) => {
    setDone(true);
    const now = havingLine();
    const isTheirs = Object.values(now.given).some((step) => step.by === 'them');
    by(isTheirs ? storyFrom(now) : undefined, where);
  };

  const leavePlaces = () => {
    setPlacing(false);
    setWay('back');
  };

  // A step told in what they said at one before it has no line of its own.
  const before = STEPS.slice(0, STEPS.indexOf(at)).filter(
    (step) => !toldAlready(telling).includes(step),
  );
  const isFirst = at === 'started';
  return (
    <section
      className={card['card']}
      aria-labelledby={`${title} ${asked}`}
      data-ground="attention"
      inert={done}
    >
      <div className={card['head']}>
        <ForYou id={title} />
        <p
          className={story['count']}
        >{`${String(STEPS.indexOf(at) + 1)} of ${String(STEPS.length)}`}</p>
        <MoreMenu
          label="More for this question"
          items={[
            { id: 'type', label: 'I’ll write the answer myself' },
            ...(onNotAsked === undefined ? [] : [{ id: 'not', label: NOT_ASKED['a-time-when'] }]),
          ]}
          onAction={(id) => {
            if (id === 'type') leave(onType);
            else if (onNotAsked !== undefined) leave(onNotAsked);
          }}
        />
      </div>
      <Asked id={asked} heading={heading} answered={!isFirst}>
        {question}
      </Asked>
      {isFirst && !placing && telling.given.started === undefined && (
        <p className={story['hint']}>
          {writes ? 'Three taps, then I’ll write it.' : 'Three taps, and there’s your answer.'}
        </p>
      )}
      {!isFirst && (
        <ul className={styles['taken']} aria-label="Your story so far">
          {before.map((step) => {
            const one = telling.given[step];
            return (
              <li key={step}>
                <PlainButton
                  className={styles['took'] ?? ''}
                  data-passed={one === undefined || undefined}
                  onPress={() => {
                    goTo(step, 'back');
                  }}
                >
                  <span className={styles['mark']} aria-hidden="true">
                    {one === undefined ? null : check}
                  </span>
                  <span className={styles['words']}>{one?.words ?? PROMPTS[step]}</span>
                  <span className={styles['change']}>
                    {one === undefined ? 'Answer' : 'Change'}
                  </span>
                </PlainButton>
              </li>
            );
          })}
        </ul>
      )}
      <ComesIn ref={body} key={shown} way={way} data-leads={!isFirst || undefined}>
        {placing ? (
          <>
            <p id={prompt} className={`${story['prompt'] ?? ''} ${styles['prompt'] ?? ''}`}>
              Where was it?
            </p>
            <Pills
              choices={places.choices}
              labelledBy={prompt}
              sentences
              picked={place}
              holds
              onPick={(id) => {
                setPlace(id);
                setView('first');
                leavePlaces();
              }}
            />
            <div className={story['ways']} data-links>
              <Button variant="link" onPress={leavePlaces}>
                Back
              </Button>
            </div>
          </>
        ) : (
          <>
            <p id={prompt} className={`${story['prompt'] ?? ''} ${styles['prompt'] ?? ''}`}>
              {PROMPTS[at]}
            </p>
            {isFirst && (
              <p className={styles['place']}>
                {where !== undefined && <span>{atPlace(where)}</span>}
                <Button
                  variant="link"
                  inLine
                  onPress={() => {
                    setWay('onward');
                    setPlacing(true);
                  }}
                >
                  {where === undefined ? 'Say where it was' : 'Somewhere else'}
                </Button>
              </p>
            )}
            {view !== 'own' && (
              <Pills
                choices={[
                  ...four.map((each, index) => ({ id: String(index), words: each })),
                  {
                    id: ELSE,
                    words: view === 'first' ? 'Something else' : 'None of these',
                    isQuiet: true,
                  },
                ]}
                labelledBy={prompt}
                sentences
                picked={given?.by === 'tap' ? pickedAt(four, given.words) : undefined}
                holds
                onPick={pick}
              />
            )}
            <Form
              className={styles['own'] ?? ''}
              onSubmit={(event) => {
                event.preventDefault();
                const said = words.trim();
                if (said !== '') give(said, 'them');
              }}
            >
              <SayIt
                speech={speech}
                look="icon"
                isDisabled={done}
                value={words}
                onChange={setWords}
                onType={() => {
                  line.current?.focus();
                }}
              >
                {({ trigger, states }) => (
                  <>
                    <div className={styles['line']}>
                      <LineBox
                        box={line}
                        words={words}
                        aria-label={`${PROMPTS[at]} In your own words`}
                        className={styles['box'] ?? ''}
                        data-open={view === 'own' || undefined}
                        placeholder={
                          view === 'own' ? 'Tell it like you’d tell a friend' : 'Or say it your way'
                        }
                        value={words}
                        onChange={(event) => {
                          setWords(event.target.value);
                        }}
                      />
                      {trigger}
                    </div>
                    {states}
                  </>
                )}
              </SayIt>
              {words.trim() !== '' && (
                <Button variant="secondary" type="submit">
                  Next
                </Button>
              )}
            </Form>
            <div className={story['ways']} data-links>
              <Button variant="link" onPress={pass}>
                {given !== undefined ? 'Keep it' : isWhole ? 'That’s the whole story' : 'Skip'}
              </Button>
              {view === 'own' && (
                <Button
                  variant="link"
                  onPress={() => {
                    setWay('back');
                    setView('first');
                  }}
                >
                  Show the choices
                </Button>
              )}
            </div>
          </>
        )}
      </ComesIn>
    </section>
  );
}

/** Which of these was tapped, as its pill is known, or none of them. */
function pickedAt(four: readonly string[], tapped: string): string | undefined {
  const index = four.indexOf(tapped);
  return index === -1 ? undefined : String(index);
}
