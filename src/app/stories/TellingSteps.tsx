import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useGrow } from '../../ui/grow';
import type { StoryFields } from '../../bank/entry';
import { Button } from '../../ui/components/Button';
import moment from '../../ui/components/moment.module.css';
import { TargetBar, useFilling } from '../../ui/components/Progress';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { StoryCheck } from '../panel/StoryCheck';
import story from '../panel/story-card.module.css';
import { useThingTitle } from '../PageHead';
import { KeptThisTime } from './KeptThisTime';
import { ListenFor } from './ListenFor';
import styles from './stories.module.css';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { figure } from '../../lib/written-in';

/** A step of a way in: what's asked, and how a story told for it is kept. */
export interface TellingStep {
  /** What's asked, as the step's heading: a resume line, quoted, or an interview question. */
  ask: string;
  /** Under it, in the small type: the line's job, or examples; nothing where it's empty. */
  under: string;
  /** In the box as the step comes, to change as they like: a passage they pasted. */
  words?: string;
  /** The story kept for this step: their words, and the chips they kept, each confirmed. */
  keeps: (words: string, facts: readonly string[]) => StoryFields;
}

/** The box's hint: what a story told has in it, which the list beside it says where it shows. */
const PARTS = 'What was going on, what you did, and how it ended. Rough numbers are fine.';

/** Why a step is being told again: nothing told, nothing heard, or every chip taken off. */
const AGAIN = {
  empty: 'Tell it first, or skip this one.',
  unheard: 'I couldn’t find anything to keep in that. Say what you did and how it ended.',
  removed: 'Nothing kept from that. Change it, or skip this one.',
} as const;

/** Where a step's telling stands: told (again, and why), read back as chips, or not kept. */
type Telling =
  | { step: 'tell'; again?: keyof typeof AGAIN | 'failed' }
  | {
      step: 'check';
      words: string;
      heard?: readonly string[];
      hears: Promise<readonly string[]>;
      /** Why nothing was heard, once `hears` is over: nothing in it, or the hearing failed. */
      none: () => 'unheard' | 'failed';
    }
  | { step: 'failed'; fields: StoryFields; tries: number };

/** How far into a step each is, for it to come in from the right going on, or the left going back. */
const DEPTH: Readonly<Record<Telling['step'], number>> = { tell: 0, check: 1, failed: 2 };

/** The longest a story takes to be heard, in milliseconds, with nothing said of the wait. */
const AT_ONCE = 120;

/** What the title's row says of the last press: a story being kept, or kept. */
type Said = 'keeping' | 'kept';

const check = (
  <svg className={styles['tick']} viewBox="0 0 24 24" strokeWidth="3" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * A way in to add a story, a step at a time (SPEC 4.14's stocking up; DESIGN 7's Stories page),
 * on a card under the way's title and where it is ("Line 2 of 14"). What they tell is read back
 * as chips (`hear`), and only "These are right" keeps a story, of the chips left. Each step can
 * be skipped, and "Done for now" ends it at any point. A way of one step says neither where it
 * is nor "Skip this one", as there's nothing to skip to: only "Cancel".
 *
 * Its parts are rows for `glideRows`, which `WayIn` moves at each press as the panel's are (DESIGN
 * 5.4): a question whole, what's asked of it under that, and the links under the card. What's kept
 * is listed beside the card as it's kept.
 */
export function TellingSteps({
  title,
  counted,
  prompt,
  hint,
  example,
  steps,
  tip,
  hear,
  keep,
  speech,
  onDone,
}: {
  /** The way's name, as its card has it: "From your resume". */
  title: string;
  /** What a step is called where it's counted: "Line", for "Line 2 of 14". */
  counted: string;
  /** The box's label, asked of each step. */
  prompt: string;
  /** The hint under it, where it isn't what a story told has in it (`PARTS`). */
  hint?: string;
  /** The shape of a story told, in the grey of the box before anything is typed. */
  example: string;
  /** The steps, as the way started. */
  steps: readonly TellingStep[];
  /** A tip on a story told, said over its chips: interview practice's (`tipFor`). */
  tip?: (words: string) => string | undefined;
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech?: Speech;
  /** Done: every step asked, or "Done for now". `kept` counts the stories kept. */
  onDone: (kept: number) => void;
}) {
  const heading = useId();
  const titled = useThingTitle();
  const told = useId();
  const hinted = useId();
  const [at, setAt] = useState(0);
  const [words, setWords] = useState(steps[0]?.words ?? '');
  const [telling, setTelling] = useState<Telling>({ step: 'tell' });
  const [kept, setKept] = useState<readonly StoryFields[]>([]);
  const [said, setSaid] = useState<Said>();
  const busy = said === 'keeping';
  // The telling being heard now, if one is: one at a time, and none once they've gone on from it.
  const listening = useRef<symbol>(undefined);
  const quote = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, words);
  const step = steps[at];
  const one = steps.length === 1;
  // Each one asked, told or skipped, fills its segment as they go on from it.
  const filling = useFilling(at);

  // Each step takes the keyboard as it comes: the button that brought them here, or the one that
  // kept or skipped the last step, is gone.
  useEffect(() => {
    quote.current?.focus();
  }, [at]);

  if (step === undefined) return null;

  // Read back once it's heard. Most are heard at once, so the box stays till then, and only a
  // longer wait is said ("Reading your story back…"): said for a frame or two, it's a flicker.
  const readBack = (told: string) => {
    if (listening.current !== undefined) return;
    const mine = Symbol('telling');
    listening.current = mine;
    let none: 'unheard' | 'failed' = 'unheard';
    const hears = hear(told).catch((error: unknown): readonly string[] => {
      logger.error('Stories: what a story told says couldn’t be looked for', error);
      none = 'failed';
      return [];
    });
    const waited = new Promise<undefined>((over) => {
      setTimeout(over, AT_ONCE);
    });
    void Promise.race([hears, waited]).then((heard) => {
      if (listening.current !== mine) return;
      listening.current = undefined;
      if (heard?.length === 0) setTelling({ step: 'tell', again: none });
      else
        setTelling({
          step: 'check',
          words: told,
          hears,
          none: () => none,
          ...(heard && { heard }),
        });
    });
  };

  const onward = (story?: StoryFields) => {
    listening.current = undefined;
    const now = story === undefined ? kept : [story, ...kept];
    setKept(now);
    setSaid(story === undefined ? undefined : 'kept');
    setWords(steps[at + 1]?.words ?? '');
    setTelling({ step: 'tell' });
    if (at + 1 >= steps.length) onDone(now.length);
    else setAt(at + 1);
  };

  // What they were on stays while it's kept, which takes no time worth a step of its own.
  const keeping = (fields: StoryFields, tries = 1) => {
    if (busy) return;
    setSaid('keeping');
    keep(fields).then(
      () => {
        onward(fields);
      },
      () => {
        setSaid(undefined);
        setTelling({ step: 'failed', fields, tries });
      },
    );
  };

  return (
    <section className={styles['way']} aria-labelledby={heading} data-glide-rows>
      <div className={styles['head']} data-glide="way">
        <h2 id={heading} ref={titled} tabIndex={-1} className={styles['wayTitle']}>
          {title}
          {!one && (
            <span className={styles['where']}>
              {counted} {figure(at + 1)} of {figure(steps.length)}
              <span
                className={styles['asked']}
                style={{ '--steps': steps.length } as CSSProperties}
              >
                <TargetBar
                  done={at}
                  of={steps.length}
                  {...(filling === undefined ? {} : { filling })}
                />
              </span>
            </span>
          )}
        </h2>
        <p role="status" className={styles['said']}>
          {said === 'kept' && (
            <>
              <span className={`${styles['saidMark'] ?? ''} ${moment['pop'] ?? ''}`}>{check}</span>
              Kept.
            </>
          )}
        </p>
      </div>
      <div className={styles['round']} data-glide-rows>
        <div className={styles['telling']} data-glide-rows>
          <div className={styles['card']} aria-busy={busy} data-glide-rows data-edged>
            <div key={at} className={styles['question']} data-glide-rows>
              <div className={styles['question']}>
                <h3 ref={quote} tabIndex={-1} className={styles['line']}>
                  {step.ask}
                </h3>
                {step.under !== '' && <p className={styles['under']}>{step.under}</p>}
                {/* There before it says anything, so it's heard when it does, as the chips take
                  the keyboard as they come. */}
                {tip !== undefined && (
                  <p role="status" className={styles['tip']}>
                    {telling.step === 'check' && (
                      <span className={`${styles['tipWords'] ?? ''} ${moment['onward'] ?? ''}`}>
                        {tip(telling.words)}
                      </span>
                    )}
                  </p>
                )}
              </div>
              {telling.step === 'tell' && (
                <div
                  key="tell"
                  className={styles['question']}
                  data-glide-rows
                  data-depth={DEPTH.tell}
                >
                  <label htmlFor={told} className={story['prompt']}>
                    {prompt}
                  </label>
                  <p
                    id={hinted}
                    className={`${story['hint'] ?? ''} ${hint === undefined ? (styles['partsHint'] ?? '') : ''}`.trim()}
                  >
                    {hint ?? PARTS}
                  </p>
                  {telling.again === 'failed' ? (
                    <Failure
                      error={ERRORS.storyUnheard}
                      className={styles['failed']}
                      step="stories"
                    />
                  ) : (
                    telling.again !== undefined && (
                      <p role="alert" className={styles['again']}>
                        {AGAIN[telling.again]}
                      </p>
                    )
                  )}
                  {/* Telling it out loud is the big button, and the box under it an equal way in,
                      as on the story card; but a box that comes full is read and changed, not
                      told, so there "Say it" only adds to it, and isn't the big button. */}
                  <SayIt
                    speech={speech}
                    prominent={step.words === undefined}
                    value={words}
                    onChange={setWords}
                    onType={() => {
                      box.current?.focus();
                    }}
                  />
                  <textarea
                    ref={box}
                    id={told}
                    aria-describedby={hinted}
                    className={story['box']}
                    placeholder={example}
                    value={words}
                    onChange={(event) => {
                      setWords(event.target.value);
                    }}
                  />
                  <span>
                    <Button
                      variant="secondary"
                      onPress={() => {
                        const given = words.trim();
                        setSaid(undefined);
                        if (given === '') setTelling({ step: 'tell', again: 'empty' });
                        else readBack(given);
                      }}
                    >
                      Next
                    </Button>
                  </span>
                </div>
              )}
              {telling.step === 'check' && (
                <div key="check" className={styles['question']} data-depth={DEPTH.check}>
                  <StoryCheck
                    words={telling.words}
                    hear={() => telling.hears}
                    {...(telling.heard && { heard: telling.heard })}
                    story={{}}
                    keeping={busy}
                    onDone={({ facts = [] }) => {
                      if (facts.length > 0) keeping(step.keeps(telling.words, facts));
                      else {
                        // Chips heard and none kept: they took them all off.
                        void telling.hears.then(({ length }) => {
                          setTelling({
                            step: 'tell',
                            again: length > 0 ? 'removed' : telling.none(),
                          });
                        });
                      }
                    }}
                  />
                </div>
              )}
              {telling.step === 'failed' && (
                <div key="failed" className={styles['question']} data-depth={DEPTH.failed}>
                  {/* New each time it fails, so it's heard each time. */}
                  <p key={telling.tries} role="alert" className={styles['failed']}>
                    {ERRORS.storyKept.words}
                  </p>
                  <span>
                    <Button
                      variant="secondary"
                      isPending={busy}
                      working="Keeping it"
                      onPress={() => {
                        keeping(telling.fields, telling.tries + 1);
                      }}
                    >
                      Try again
                    </Button>
                  </span>
                  {/* Under its button, as an error state's code is. */}
                  <ErrorCode error={ERRORS.storyKept} step="stories" />
                </div>
              )}
            </div>
          </div>
          <span className={styles['onward']}>
            {!one && (
              <Button
                variant="link"
                isDisabled={busy}
                onPress={() => {
                  onward();
                }}
              >
                Skip this one
              </Button>
            )}
            <Button
              variant="link"
              isDisabled={busy}
              onPress={() => {
                onDone(kept.length);
              }}
            >
              {one ? 'Cancel' : 'Done for now'}
            </Button>
          </span>
        </div>
        <div className={styles['beside']} data-glide-rows>
          <ListenFor words={words} cameWith={step.words ?? ''} />
          {kept.length > 0 && <KeptThisTime stories={kept} />}
        </div>
      </div>
    </section>
  );
}
