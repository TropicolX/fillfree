import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import moment from '../../ui/components/moment.module.css';
import { Pills } from '../../ui/components/Pills';
import type { Unplaced } from '../../writing/people';
import type { StoryDraft } from './story';
import styles from './story-card.module.css';

/** Who someone is to them, as the card offers it, by what a request says for each. */
const WHO = [
  { id: 'my manager', words: 'My manager' },
  { id: 'a colleague', words: 'A colleague' },
  { id: 'someone I managed', words: 'Someone I managed' },
  { id: 'a client', words: 'A client' },
  { id: 'someone', words: 'Someone else' },
] as const;
const NO_ONE = 'no one';

/**
 * The story card's "who's who" (SPEC 4.14: "Other people's names become 'a client' or 'my
 * manager' … unless the person says otherwise"; DESIGN 6): for each person code can't place in
 * their words (`unplaced`), who they are to them, so a request says that and never the name. "Not a
 * person" only where nothing in their words says it's someone. It follows their telling, so its
 * first question takes the keyboard as it comes, and each answer joins the story as it's given.
 */
export function StoryWho({
  asks,
  story,
  onGive,
  onDone,
  skip,
}: {
  /** Who to ask about, two at most, in the order their words name them. */
  asks: readonly Unplaced[];
  story: StoryDraft;
  onGive: (next: StoryDraft) => void;
  /** Done asking, with the story as it now is. */
  onDone: (story: StoryDraft) => void;
  /** The card's "Skip", under the taps. */
  skip: ReactNode;
}) {
  const asked = useId();
  const [at, setAt] = useState(0);
  const step = useRef<HTMLDivElement>(null);
  useEffect(() => {
    step.current?.querySelector<HTMLElement>('button')?.focus();
  }, [at]);
  const ask = asks[at];
  if (ask === undefined) return null;

  const pick = (id: string) => {
    const next = {
      ...story,
      people: [...(story.people ?? []), { name: ask.name, as: id === NO_ONE ? null : id }],
    };
    onGive(next);
    if (at + 1 < asks.length) setAt(at + 1);
    else onDone(next);
  };

  return (
    <div ref={step} key={at} className={`${styles['step'] ?? ''} ${moment['onward'] ?? ''}`}>
      <p id={asked} className={styles['prompt']}>
        Who’s {ask.shown}?
      </p>
      <p className={styles['hint']}>
        I’ll say this in place of their name, so it isn’t sent to your AI.
      </p>
      <Pills
        choices={[...WHO, ...(ask.sure ? [] : [{ id: NO_ONE, words: 'Not a person' }])]}
        labelledBy={asked}
        holds
        onPick={pick}
      />
      <div className={styles['ways']}>{skip}</div>
    </div>
  );
}
