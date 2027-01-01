import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useGrow } from '../../ui/grow';
import type { StoryFields } from '../../bank/entry';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import type { Speech } from '../../ui/components/SayIt';
import story from '../panel/story-card.module.css';
import { useThingTitle } from '../PageHead';
import styles from './stories.module.css';
import { TellingSteps, type TellingStep } from './TellingSteps';
import { storyPasted } from './told';

/** The way's name, as its card has it. */
const TITLE = 'From a letter or review';

/** The shape of a story, in the grey of the box if they clear what was found. */
const EXAMPLE =
  'For example, our two leads wanted different launch dates, so I put both plans side by side, and we went with the later one.';

/** Why the paste step asks again: nothing pasted, or no story found in it. */
const AGAIN = {
  empty: 'Paste it first.',
  none: 'fillfree found no stories in that. A story says what happened and how it turned out.',
} as const;

/**
 * "From a letter or review" (SPEC 4.14's stocking up: "pasting old cover letters, past answers,
 * recommendations or reviews for fillfree to pull stories from"; DESIGN 7's Stories page): a box
 * to paste it into, then each story found in it (`find`) a step at a time, in the box to change
 * as they like, read back as chips, and kept only of the chips they keep.
 */
export function FromWriting({
  find,
  hear,
  keep,
  speech,
  onDone,
}: {
  /** The stories in what was pasted, as passages of it (`storiesIn`). */
  find: (text: string) => Promise<readonly string[]>;
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech?: Speech;
  /** Done: every story found asked, or "Done for now". `kept` counts the stories kept. */
  onDone: (kept: number) => void;
}) {
  const heading = useId();
  const titled = useThingTitle();
  const box = useId();
  const [text, setText] = useState('');
  const [finding, setFinding] = useState(false);
  const [again, setAgain] = useState<keyof typeof AGAIN | 'failed'>();
  const [found, setFound] = useState<readonly string[]>();
  const field = useRef<HTMLTextAreaElement>(null);
  useGrow(field, text);
  // The box takes the keyboard as the step comes: the button that brought them here is gone.
  useEffect(() => {
    field.current?.focus();
  }, []);

  const steps = useMemo(
    () =>
      (found ?? []).map((passage): TellingStep => ({
        ask: 'Is this one of your stories?',
        under: '',
        words: passage,
        keeps: storyPasted,
      })),
    [found],
  );

  if (found !== undefined) {
    return (
      <TellingSteps
        title={TITLE}
        counted="Story"
        prompt="The story"
        hint="From what you pasted. Change it as you like before it’s kept."
        example={EXAMPLE}
        steps={steps}
        hear={hear}
        keep={keep}
        speech={speech}
        onDone={onDone}
      />
    );
  }

  const look = () => {
    const pasted = text.trim();
    if (pasted === '') {
      setAgain('empty');
      return;
    }
    setAgain(undefined);
    setFinding(true);
    find(pasted).then(
      (stories) => {
        setFinding(false);
        if (stories.length === 0) setAgain('none');
        else setFound(stories);
      },
      (error: unknown) => {
        logger.error('Stories: something pasted couldn’t be looked through', error);
        setFinding(false);
        setAgain('failed');
      },
    );
  };

  return (
    <section className={styles['way']} aria-labelledby={heading} data-glide-rows>
      <div className={styles['head']} data-glide="way">
        <h2 id={heading} ref={titled} tabIndex={-1} className={styles['wayTitle']}>
          {TITLE}
        </h2>
      </div>
      <div className={styles['card']} aria-busy={finding} data-glide-rows data-edged>
        <label htmlFor={box} className={story['prompt']}>
          Paste it here
        </label>
        <p className={story['hint']}>
          A cover letter, a past answer, a reference or a review. fillfree finds the stories in it,
          and keeps nothing until you say.
        </p>
        {again === 'failed' ? (
          <Failure error={ERRORS.storyUnheard} className={styles['failed']} step="stories" />
        ) : (
          again !== undefined && (
            <p role="alert" className={styles['again']}>
              {AGAIN[again]}
            </p>
          )
        )}
        <textarea
          ref={field}
          id={box}
          className={`${story['box'] ?? ''} ${styles['pasted'] ?? ''}`}
          value={text}
          readOnly={finding}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <span>
          <NeedsInternet ai alone>
            <Button
              variant="secondary"
              isPending={finding}
              working="Looking for stories"
              onPress={look}
            >
              Find the stories
            </Button>
          </NeedsInternet>
        </span>
      </div>
      <span className={styles['onward']}>
        <Button
          variant="link"
          isDisabled={finding}
          onPress={() => {
            onDone(0);
          }}
        >
          Done for now
        </Button>
      </span>
    </section>
  );
}
