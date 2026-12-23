import { useState, type RefObject } from 'react';
import { CHOICES, Standing, type StandingTopic } from '../../bank/standing';
import { Button } from '../../ui/components/Button';
import { Pills } from '../../ui/components/Pills';
import { SalaryRangeFields, StartDate } from './AnswerFields';
import { SELF_ID, SELF_ID_WHY } from './answer-once-questions';
import styles from './answer-once.module.css';

/*
 * A question fillfree never guesses, on a card (SPEC 2.4, 4.1): onboarding's "answer once" asks
 * them one at a time, and the queue's start screen asks the ones its applications need.
 */

/** A question's answers, as its card's pills offer them: all but one left out where it's said. */
export const choicesOf = (topic: StandingTopic, leaveOut?: string) =>
  Object.entries(CHOICES[topic] as Record<string, string>)
    .filter(([id]) => id !== leaveOut)
    .map(([id, words]) => ({ id, words }));

/** "Press 1 or 2", "Press 1 to 4": the keys a card's pills answer to. */
export const keysFor = (count: number) =>
  count === 1 ? 'Press 1' : count === 2 ? 'Press 1 or 2' : `Press 1 to ${String(count)}`;

/**
 * One question: its label, the question, its answers as pills with their keys, and its ways out.
 * Still, it's a picture of a card just answered, as it looked: no heading to find, no keys.
 */
export function AnswerCard({
  topic,
  face,
  choices,
  picked,
  question,
  onAnswer,
  onLater,
  laterWords = 'Ask me when it comes up',
  current,
  onDeclineAll,
  still = false,
  heading: Heading = 'h2',
}: {
  topic: StandingTopic;
  /** Its label, its question, and a line under the question. */
  face: { label: string; question: string; note: string | undefined };
  choices: { id: string; words: string }[];
  /** The answer being saved, which plays the small moment. */
  picked: string | undefined;
  question: RefObject<HTMLHeadingElement | null> | undefined;
  onAnswer: (standing: Standing) => void;
  /** "Ask me when it comes up", on every card with no answer of its own that says so. */
  onLater: (() => void) | undefined;
  /** Its words, which are "Keep my answer" on a card brought back to change what was said. */
  laterWords?: string | undefined;
  /** What they said before, on a card brought back to change it: its pill chosen, and in words. */
  current?: { choice: string; words: string } | undefined;
  /** Only on the self-ID cards: "prefer not to say to all of these". */
  onDeclineAll: (() => void) | undefined;
  still?: boolean;
  /**
   * The question's heading, by its place on the page: onboarding's step, where the card is the
   * step, or a page's section, where it asks in a card title's size, under the page's own.
   */
  heading?: 'h2' | 'h4';
}) {
  const { label, question: asked, note } = face;
  // A choice that needs more than a press ("Pick a date") opens its fields, saved with them.
  const [more, setMore] = useState<string>();
  const pick = (choice: string) => {
    if ((topic === 'start' && choice === 'date') || (topic === 'salary' && choice === 'range')) {
      setMore(choice);
    } else {
      // Another choice closes a choice's fields, and shows as picked while it saves.
      setMore(undefined);
      onAnswer(Standing.parse({ topic, choice }));
    }
  };
  return (
    <>
      <span className={styles['label']}>{label}</span>
      {still ? (
        <p className={styles['question']}>{asked}</p>
      ) : (
        <Heading
          id="the-question"
          ref={question}
          tabIndex={-1}
          className={Heading === 'h2' ? styles['question'] : styles['sectionQuestion']}
        >
          {asked}
        </Heading>
      )}
      {note !== undefined && <p className={styles['note']}>{note}</p>}
      {/* Said in words, not only by the pill's fill, which a screen reader doesn't hear. */}
      {current !== undefined && <p className={styles['note']}>You said: {current.words}.</p>}
      <Pills
        labelledBy="the-question"
        choices={choices}
        picked={picked ?? more ?? current?.choice}
        landing={picked !== undefined}
        keys={!still}
        onPick={pick}
      />
      {topic === 'salary' && (
        <p className={styles['note']}>Only filled in when a form asks for it.</p>
      )}
      {more === 'date' && (
        <StartDate
          onSave={(date) => {
            onAnswer(Standing.parse({ topic: 'start', choice: 'date', date }));
          }}
        />
      )}
      {more === 'range' && (
        <SalaryRangeFields
          onSave={(range) => {
            onAnswer(Standing.parse({ topic: 'salary', choice: 'range', range }));
          }}
        />
      )}
      {SELF_ID.includes(topic) && <p className={styles['note']}>{SELF_ID_WHY}</p>}
      {onDeclineAll !== undefined && (
        <div>
          <Button variant="link" onPress={onDeclineAll}>
            Prefer not to say to all of these
          </Button>
        </div>
      )}
      <div className={styles['foot']}>
        {onLater !== undefined && (
          <Button variant="link" onPress={onLater}>
            {laterWords}
          </Button>
        )}
        <span className={styles['keys']}>{keysFor(choices.length)}</span>
      </div>
    </>
  );
}
