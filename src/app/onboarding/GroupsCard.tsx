import { useState, type ReactNode, type RefObject } from 'react';
import {
  ETHNIC_GROUPS,
  GROUP_WORDS,
  questionOf,
  Standing,
  type EthnicGroup,
} from '../../bank/standing';
import { Button } from '../../ui/components/Button';
import field from '../../ui/components/field.module.css';
import { TickPills } from '../../ui/components/TickPills';
import { keysFor } from './AnswerCard';
import { SELF_ID_WHY } from './answer-once-questions';
import { CardFoot } from './CardFoot';
import styles from './answer-once.module.css';

/** The card's choices: each group, then "Prefer not to say", which stands alone. */
const CHOICES = [
  ...ETHNIC_GROUPS.map((group) => ({ id: group, words: GROUP_WORDS[group] })),
  { id: 'not-say', words: 'Prefer not to say' },
];

const isGroup = (id: string): id is EthnicGroup =>
  (ETHNIC_GROUPS as readonly string[]).includes(id);

/**
 * Ethnicity on "answer once" (DESIGN 6, "Self-ID on “answer once”"): the groups that describe
 * them, as many as apply, ticked and then saved; or "Prefer not to say", saved at its press. Still,
 * it's a picture of the card just answered, its ticks as they were.
 */
export function GroupsCard({
  question,
  ticked: start = [],
  current,
  onAnswer,
  onLater,
  laterWords,
  onDeclineAll,
  unsaved,
  still = false,
  heading: Heading = 'h2',
}: {
  question: RefObject<HTMLHeadingElement | null> | undefined;
  /** What's ticked to begin with: their groups, on a card brought back to change them. */
  ticked?: readonly string[];
  /** What they said before, on a card brought back to change it, in words. */
  current?: string | undefined;
  onAnswer: (standing: Standing) => void;
  onLater: (() => void) | undefined;
  laterWords?: string | undefined;
  onDeclineAll: (() => void) | undefined;
  /** That their answer wasn't saved, and the way to try again. */
  unsaved?: ReactNode;
  still?: boolean;
  /** The question's heading, by its place on the page, as an `AnswerCard`'s is. */
  heading?: 'h2' | 'h4';
}) {
  const [ticked, setTicked] = useState<readonly string[]>(start);
  const [error, setError] = useState<string>();
  const { label, question: asked } = questionOf('ethnicity');
  const toggle = (id: string) => {
    setError(undefined);
    if (id === 'not-say') {
      setTicked([id]);
      onAnswer(Standing.parse({ topic: 'ethnicity', choice: 'not-say' }));
      return;
    }
    setTicked((before) =>
      before.includes(id) ? before.filter((each) => each !== id) : [...before.filter(isGroup), id],
    );
  };
  const save = () => {
    const groups = ETHNIC_GROUPS.filter((group) => ticked.includes(group));
    if (groups.length === 0) {
      setError('Pick one or more, or Prefer not to say.');
      return;
    }
    onAnswer(Standing.parse({ topic: 'ethnicity', choice: 'groups', groups }));
  };
  return (
    <>
      {Heading !== 'h2' && <span className={styles['label']}>{label}</span>}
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
      <p className={styles['note']}>
        Pick all that apply. Where a form’s groups are finer than these, it asks you.
      </p>
      {current !== undefined && <p className={styles['note']}>You said: {current}.</p>}
      <TickPills
        labelledBy="the-question"
        choices={CHOICES}
        ticked={ticked}
        keys={!still}
        onToggle={toggle}
      />
      {unsaved}
      {error !== undefined && (
        <p role="alert" className={field['error']}>
          <svg
            className={field['errorIcon']}
            viewBox="0 0 24 24"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9.5" />
            <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
          </svg>
          {error}
        </p>
      )}
      <p className={styles['note']}>{SELF_ID_WHY}</p>
      <CardFoot
        save={
          <Button variant="primary" onPress={save}>
            Save
          </Button>
        }
        onLater={onLater}
        laterWords={laterWords}
        onDeclineAll={onDeclineAll}
        keys={`${keysFor(CHOICES.length)}, then Save`}
      />
    </>
  );
}
