import { useId } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import type { BankEntry } from '../../bank/entry';
import { STORY_THEMES, themesOf } from '../../questions/themes';
import chips from '../../ui/components/tap-card.module.css';
import type { StoryChanges } from './changes';
import styles from './stories.module.css';
import { useSaved } from './use-saved';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * The themes a story is a good answer for, on the story (SPEC 4.14's coverage of common
 * question kinds): the seven, as chips the person turns on and off, each saved as it's tapped.
 * fillfree gives a story only the theme it was told for, never one guessed from its words, so the
 * rest are the person's to give.
 */

const check = (
  <svg className={chips['check']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export function StoryThemes({
  story,
  changes,
}: {
  story: Pick<BankEntry, 'id' | 'questionKinds'>;
  changes: StoryChanges;
}) {
  const heading = useId();
  const { shown, failed, tap } = useSaved(themesOf(story.questionKinds), story);
  return (
    <section className={styles['part']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        Good for questions about
      </h3>
      <ToggleButtonGroup
        selectionMode="multiple"
        selectedKeys={shown}
        onSelectionChange={(keys) => {
          const next = themesOf([...keys].map(String));
          tap(next, () => changes.themes(story.id, next));
        }}
        aria-labelledby={heading}
        className={`${chips['chips'] ?? ''} ${styles['topics'] ?? ''}`}
      >
        {STORY_THEMES.map(({ id, name }) => (
          <ToggleButton key={id} id={id} className={chips['chip']}>
            {({ isSelected }) => (
              <>
                {isSelected && check}
                {name}
              </>
            )}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {failed && <Failure error={ERRORS.storySaved} step="stories" className={styles['failed']} />}
    </section>
  );
}
