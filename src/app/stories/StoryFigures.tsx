import type { BankEntry } from '../../bank/entry';
import { Switch } from '../../ui/components/Choice';
import { sumsIn } from '../../writing/figures';
import type { StoryChanges } from './changes';
import styles from './stories.module.css';
import { useSaved } from './use-saved';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * Sending a story's sums of money as told, on the story (SPEC 4.14: "… and sensitive figures are
 * made general, unless the person says otherwise"): a switch, saved as it's flipped, as "Keep
 * private" is, on a story with a sum in it. Off, a request says how big each sum was.
 */

export function StoryFigures({
  story,
  changes,
}: {
  story: Pick<BankEntry, 'id' | 'words' | 'facts' | 'exactFigures'>;
  changes: StoryChanges;
}) {
  const { shown, failed, tap } = useSaved(story.exactFigures, story);
  const told = [story.words, ...story.facts.map(({ text }) => text)].join('\n');
  if (sumsIn(told).length === 0) return null;
  return (
    <div className={styles['private']}>
      <Switch
        isSelected={shown}
        onChange={(on) => {
          tap(on, () => changes.exactFigures(story.id, on));
        }}
        description="Off, fillfree tells your AI how big each sum was, as “a six-figure saving”, not the sum."
      >
        Send exact sums
      </Switch>
      {failed && <Failure error={ERRORS.storySaved} step="stories" className={styles['failed']} />}
    </div>
  );
}
