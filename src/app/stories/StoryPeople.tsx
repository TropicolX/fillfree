import { useId } from 'react';
import type { BankEntry } from '../../bank/entry';
import { Select } from '../../ui/components/Select';
import type { StoryChanges } from './changes';
import { AS_WORDS, namedIn, NO_ONE, THEIR_NAME, WHO, withChoice } from './named';
import styles from './stories.module.css';
import { useSaved } from './use-saved';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * "People in it", on a story (SPEC 4.14: "Other people's names become 'a client' or 'my
 * manager' … unless the person says otherwise"; DESIGN 6, the Stories page): who the story names
 * and how fillfree says each, as a select a person, saved as it's chosen, as the themes are.
 * Where the story names no one, it isn't shown.
 */

export function StoryPeople({
  story,
  known,
  changes,
}: {
  story: Pick<BankEntry, 'id' | 'words' | 'facts' | 'people' | 'where'>;
  /** What the profile in use names, and its skills: never a person here. */
  known: readonly string[];
  changes: StoryChanges;
}) {
  const heading = useId();
  const { shown, failed, tap } = useSaved(story.people, story);
  const rows = namedIn({ ...story, people: shown }, known);
  if (rows.length === 0) return null;
  return (
    <section className={styles['part']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        People in it
      </h3>
      <p className={styles['note']}>
        fillfree says who they are in answers and to your AI, not their name.
      </p>
      <div className={styles['people']}>
        {rows.map(({ name, chosen, words }) => (
          <Select
            key={name}
            label={name}
            options={[
              ...(words === undefined
                ? []
                : [{ id: AS_WORDS, label: words.charAt(0).toUpperCase() + words.slice(1) }]),
              ...WHO,
              { id: THEIR_NAME, label: 'Use their name' },
              { id: NO_ONE, label: 'Not a person' },
            ]}
            value={chosen ?? null}
            placeholder="Not said yet"
            {...(chosen === undefined ? { help: 'It goes by their name until you choose.' } : {})}
            onChange={(key) => {
              if (key === null) return;
              const next = withChoice(shown, name, String(key));
              tap(next, () => changes.people(story.id, next));
            }}
          />
        ))}
      </div>
      {failed && <Failure error={ERRORS.storySaved} step="stories" className={styles['failed']} />}
    </section>
  );
}
