import { useEffect, useId, useRef, useState } from 'react';
import type { BankEntry } from '../../bank/entry';
import { Button } from '../../ui/components/Button';
import { Radio, RadioGroup } from '../../ui/components/Choice';
import { showToast } from '../../ui/components/Toast';
import type { StoryChanges } from './changes';
import { FACTS_MOST } from './edited';
import { clashesOf, clashKey, merged, type Answers, type Right } from './merged';
import { storyRow } from './story-rows';
import styles from './stories.module.css';
import { ERRORS, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * Another story merged into this one (SPEC 4.14's "merge"), in place of its parts, as
 * the editor is: the person picks the story that's the same one, says which fact is right where the
 * two disagree (`clashesOf`), sees the story it makes, and merges. A toast's "Undo" puts both back.
 * Where the two can't be merged, it says why, and offers only the way back.
 */

export function StoryMerge({
  story,
  others,
  changes,
  onDone,
}: {
  story: BankEntry;
  /** The person's other stories, newest first. */
  others: readonly BankEntry[];
  /** Saves the merge. */
  changes: StoryChanges;
  /** Leaves it: `true` where the two are one now. */
  onDone: (merged: boolean) => void;
}) {
  const [otherId, setOtherId] = useState<string>();
  const [answers, setAnswers] = useState<Answers>({});
  // "Merge stories" pressed with a disagreement still unanswered, which it then names.
  const [asked, setAsked] = useState(false);
  const [merging, setMerging] = useState(false);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const questions = useRef<HTMLDivElement>(null);
  const heading = useId();
  const made = useId();

  const other = others.find(({ id }) => id === otherId);
  const clashes = other === undefined ? [] : clashesOf(story, other);
  const open = clashes.findIndex((clash) => answers[clashKey(clash)] === undefined);
  // Whether they can be merged shows before any answer, as no answer changes how many facts or
  // words there are; the story it makes shows once every disagreement is answered.
  const every = (right: Right): Answers =>
    Object.fromEntries(clashes.map((clash) => [clashKey(clash), right]));
  const result = other && merged(story, other, { ...every('kept'), ...answers });
  const facts =
    result?.kind === 'merged' ? result.story.facts.filter((fact) => fact.confirmed) : [];

  useEffect(() => {
    box.current?.querySelector('input')?.focus();
  }, []);
  // Escape anywhere in it leaves it, as it leaves the editor.
  useEffect(() => {
    const element = box.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onDone(false);
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, [onDone]);

  const merge = async () => {
    if (other === undefined) return;
    if (open !== -1) {
      setAsked(true);
      questions.current
        ?.querySelectorAll('[role="radiogroup"]')
        [open]?.querySelector('input')
        ?.focus();
      return;
    }
    setMerging(true);
    setFailed(false);
    let was: readonly BankEntry[];
    try {
      was = await changes.merge(story.id, other.id, answers);
    } catch {
      setMerging(false);
      setFailed(true);
      return;
    }
    // Where they can't be put back, the toast says so, and its "Undo" tries again.
    const undo = async () => {
      try {
        await changes.restore(...was);
      } catch {
        showToast({ text: withCode(ERRORS.mergeUndone), undo });
      }
    };
    showToast({ text: 'Stories merged.', undo });
    onDone(true);
  };

  const otherName = other === undefined ? '' : storyRow(other).title;
  return (
    <div ref={box} className={styles['editor']} role="group" aria-labelledby={heading}>
      <div className={styles['part']}>
        <h3 id={heading} className={styles['title']}>
          Merge another story into this one
        </h3>
        <p className={styles['note']}>
          This one keeps its name, and takes in the other’s words, facts and themes. The other
          leaves your list.
        </p>
      </div>
      <RadioGroup
        label="Which story is the same one?"
        value={otherId ?? null}
        onChange={(id) => {
          setOtherId(id);
          setAsked(false);
          setFailed(false);
        }}
      >
        {others.map((each) => {
          const { id, title, meta } = storyRow(each);
          return (
            <Radio key={id} value={id} {...(meta !== '' && { description: meta })}>
              {title}
            </Radio>
          );
        })}
      </RadioGroup>
      {result?.kind === 'too-many-facts' && (
        <p role="status" className={styles['words']}>
          Together they have {result.count} facts, and a story keeps {FACTS_MOST}. Remove some from
          either story first.
        </p>
      )}
      {result?.kind === 'too-long' && (
        <p role="status" className={styles['words']}>
          Together their words are longer than a story keeps. Shorten one of them first.
        </p>
      )}
      {result?.kind === 'merged' && clashes.length > 0 && (
        <div ref={questions} className={styles['part']}>
          {clashes.map((clash) => (
            <RadioGroup
              key={clashKey(clash)}
              label="These two don’t agree. Which is right?"
              value={answers[clashKey(clash)] ?? null}
              onChange={(right) => {
                setAnswers({ ...answers, [clashKey(clash)]: right as Right });
              }}
            >
              <Radio value="kept" description="In this story">
                {clash.kept.text}
              </Radio>
              <Radio value="other" description={`In “${otherName}”`}>
                {clash.other.text}
              </Radio>
            </RadioGroup>
          ))}
        </div>
      )}
      {result?.kind === 'merged' && open === -1 && (
        <section className={styles['card']} aria-labelledby={made}>
          <h3 id={made} className={styles['title']}>
            The story it makes
          </h3>
          {result.story.words !== '' && (
            <div className={styles['part']}>
              <h4 className={styles['note']}>In your words</h4>
              <p className={styles['words']}>{result.story.words}</p>
            </div>
          )}
          {facts.length > 0 && (
            <div className={styles['part']}>
              <h4 className={styles['note']}>Facts</h4>
              <ul className={styles['facts']}>
                {facts.map(({ id, text }) => (
                  <li key={id}>{text}</li>
                ))}
              </ul>
            </div>
          )}
          {result.story.private && !story.private && (
            <p className={styles['note']}>It will be private, as “{otherName}” is.</p>
          )}
        </section>
      )}
      {asked && open !== -1 && (
        <p role="alert" className={styles['failed']}>
          Say which is right, then merge.
        </p>
      )}
      {failed && (
        <Failure error={ERRORS.storiesMerged} step="stories" className={styles['failed']} />
      )}
      <div className={styles['editActions']}>
        {result?.kind === 'merged' && (
          <Button
            variant="primary"
            isPending={merging}
            working="Merging"
            onPress={() => void merge()}
          >
            Merge stories
          </Button>
        )}
        <Button
          variant="link"
          onPress={() => {
            onDone(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
