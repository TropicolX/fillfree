import { useId, type ReactNode } from 'react';
import type { Said } from '../../bank/entry';
import { Pills } from '../../ui/components/Pills';
import type { Unplaced } from '../../writing/people';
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
 * manager' … unless the person says otherwise"; DESIGN 6): for someone code can't place in their
 * words (`unplaced`), who they are to them, so a request says that and never the name. "Not a
 * person" only where nothing in their words says it's someone.
 */
export function StoryWho({
  ask,
  said,
  onPick,
  foot,
}: {
  /** Who it asks about. */
  ask: Unplaced;
  /** Who they've said this is already, where they have: its pill is picked. */
  said: Said | undefined;
  /** Who this is, as a request says it; null for no one. */
  onPick: (as: Said['as']) => void;
  /** The card's foot, under the taps. */
  foot: ReactNode;
}) {
  const asked = useId();
  return (
    <>
      <p id={asked} className={styles['prompt']}>
        Who’s {ask.shown}?
      </p>
      <p className={styles['hint']}>
        I’ll say this in place of their name, so it isn’t sent to your AI.
      </p>
      <Pills
        choices={[...WHO, ...(ask.sure ? [] : [{ id: NO_ONE, words: 'Not a person' }])]}
        labelledBy={asked}
        picked={said === undefined ? undefined : (said.as ?? NO_ONE)}
        holds
        onPick={(id) => {
          onPick(id === NO_ONE ? null : id);
        }}
      />
      {foot}
    </>
  );
}
