import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useGrow } from '../../ui/grow';
import type { StoryFields } from '../../bank/entry';
import { Button } from '../../ui/components/Button';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { StoryCheck } from '../panel/StoryCheck';
import story from '../panel/story-card.module.css';
import { useThingTitle } from '../PageHead';
import styles from './stories.module.css';
import { ERRORS } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';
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

/** Why a step is being told again: nothing told, nothing heard, or every chip taken off. */
const AGAIN = {
  empty: 'Tell it first, or skip this one.',
  unheard: 'I couldn’t find anything to keep in that. Say what you did and how it ended.',
  removed: 'Nothing kept from that. Change it, or skip this one.',
} as const;

/** Where a step's telling stands: told (again, and why), read back as chips, or being kept. */
type Telling =
  | { step: 'tell'; again?: keyof typeof AGAIN }
  | { step: 'check'; words: string }
  | { step: 'keeping' | 'failed'; fields: StoryFields };

/**
 * A way in to add a story, a step at a time (SPEC 4.14's stocking up; DESIGN 7's Stories page),
 * on a card under the way's title and where it is ("Line 2 of 14"). What they tell is read back
 * as chips (`hear`), and only "These are right" keeps a story, of the chips left. Each step can
 * be skipped, and "Done for now" ends it at any point. A way of one step says neither where it
 * is nor "Skip this one", as there's nothing to skip to: only "Cancel".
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
  /** The box's label, asked of each step, and the hint under it. */
  prompt: string;
  hint: string;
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
  const [at, setAt] = useState(0);
  const [words, setWords] = useState(steps[0]?.words ?? '');
  const [telling, setTelling] = useState<Telling>({ step: 'tell' });
  const [kept, setKept] = useState(0);
  const [said, setSaid] = useState('');
  const quote = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, words);
  // Whether this telling's check heard anything: with chips heard and none kept, they took them
  // all off. Cleared first, as a hearing that fails says nothing, and the last one's answer isn't
  // this one's.
  const heardAny = useRef(false);
  const hearing = useCallback(
    async (said: string) => {
      heardAny.current = false;
      const heard = await hear(said);
      heardAny.current = heard.length > 0;
      return heard;
    },
    [hear],
  );
  const step = steps[at];
  const one = steps.length === 1;

  // Each step takes the keyboard as it comes: the button that brought them here, or the one that
  // kept or skipped the last step, is gone.
  useEffect(() => {
    quote.current?.focus();
  }, [at]);

  if (step === undefined) return null;

  const onward = (keptOne: boolean) => {
    const count = kept + (keptOne ? 1 : 0);
    setKept(count);
    setSaid(keptOne ? 'Kept.' : '');
    setWords(steps[at + 1]?.words ?? '');
    setTelling({ step: 'tell' });
    if (at + 1 >= steps.length) onDone(count);
    else setAt(at + 1);
  };

  const keeping = (fields: StoryFields) => {
    setTelling({ step: 'keeping', fields });
    keep(fields).then(
      () => {
        onward(true);
      },
      () => {
        setTelling({ step: 'failed', fields });
      },
    );
  };

  const busy = telling.step === 'keeping';
  return (
    <section className={styles['way']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} ref={titled} tabIndex={-1} className={styles['wayTitle']}>
          {title}
          {!one && (
            <span className={styles['where']}>
              {counted} {figure(at + 1)} of {figure(steps.length)}
            </span>
          )}
        </h2>
        <p role="status" className={styles['said']}>
          {said}
        </p>
      </div>
      <div className={styles['card']} aria-busy={busy}>
        <h3 ref={quote} tabIndex={-1} className={styles['line']}>
          {step.ask}
        </h3>
        {step.under !== '' && <p className={styles['under']}>{step.under}</p>}
        {/* There before it says anything, so it's heard when it does, as the chips take the
            keyboard as they come. */}
        {tip !== undefined && (
          <p role="status" className={styles['tip']}>
            {telling.step === 'check' ? (tip(telling.words) ?? '') : ''}
          </p>
        )}
        {telling.step === 'tell' && (
          <>
            <label htmlFor={told} className={story['prompt']}>
              {prompt}
            </label>
            <p className={story['hint']}>{hint}</p>
            {telling.again !== undefined && (
              <p role="alert" className={styles['again']}>
                {AGAIN[telling.again]}
              </p>
            )}
            {/* Telling it out loud is the big button, and the box under it an equal way in, as on
                the story card; but a box that comes full is read and changed, not told, so there
                "Say it" only adds to it, and isn't the big button. */}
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
                  setSaid('');
                  setTelling(
                    given === ''
                      ? { step: 'tell', again: 'empty' }
                      : { step: 'check', words: given },
                  );
                }}
              >
                Next
              </Button>
            </span>
          </>
        )}
        {telling.step === 'check' && (
          <StoryCheck
            words={telling.words}
            hear={hearing}
            story={{}}
            onDone={({ facts = [] }) => {
              if (facts.length > 0) keeping(step.keeps(telling.words, facts));
              else setTelling({ step: 'tell', again: heardAny.current ? 'removed' : 'unheard' });
            }}
          />
        )}
        {telling.step === 'keeping' && <p className={story['hint']}>Keeping it…</p>}
        {telling.step === 'failed' && (
          <>
            <p role="alert" className={styles['failed']}>
              {ERRORS.storyKept.words}
            </p>
            <span>
              <Button
                variant="secondary"
                onPress={() => {
                  keeping(telling.fields);
                }}
              >
                Try again
              </Button>
            </span>
            {/* Under its button, as an error state's code is. */}
            <ErrorCode error={ERRORS.storyKept} step="stories" />
          </>
        )}
      </div>
      <span className={styles['onward']}>
        {!one && (
          <Button
            variant="link"
            isDisabled={busy}
            onPress={() => {
              onward(false);
            }}
          >
            Skip this one
          </Button>
        )}
        <Button
          variant="link"
          isDisabled={busy}
          onPress={() => {
            onDone(kept);
          }}
        >
          {one ? 'Cancel' : 'Done for now'}
        </Button>
      </span>
    </section>
  );
}
