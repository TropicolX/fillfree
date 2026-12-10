import type { BankEntry } from '../../bank/entry';
import { Switch } from '../../ui/components/Choice';
import type { StoryChanges } from './changes';
import styles from './stories.module.css';
import { useSaved } from './use-saved';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * Keeping a story private, on the story (SPEC 4.14's "mark private"): a switch, saved
 * as it's flipped, as the themes are. A private story is never used in an answer nor sent to any
 * model (SPEC 4.14), which the line under the switch says in the person's terms.
 */

export function StoryPrivate({
  story,
  changes,
}: {
  story: Pick<BankEntry, 'id' | 'private'>;
  changes: StoryChanges;
}) {
  const { shown, failed, tap } = useSaved(story.private, story);
  return (
    <div className={styles['private']}>
      <Switch
        isSelected={shown}
        onChange={(on) => {
          tap(on, () => changes.private(story.id, on));
        }}
        description="fillfree won’t use it in an answer or send it to your AI."
      >
        Keep private
      </Switch>
      {failed && <Failure error={ERRORS.storySaved} step="stories" className={styles['failed']} />}
    </div>
  );
}
