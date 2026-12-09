import { Button } from '../../ui/components/Button';
import type { VoiceChoice } from '../../writing/voice';
import type { Version } from './seen';
import styles from './ask-two.module.css';

/** What a pick taught fillfree, by its trait and end: said under the draft once it's kept. */
const LEARNED: Record<string, string> = {
  'sentences short': 'I’ll write in shorter sentences from now on.',
  'sentences long': 'I’ll write in longer sentences from now on.',
  'contractions use': 'I’ll use contractions from now on.',
  'contractions in-full': 'I’ll write words out in full from now on.',
  'tone everyday': 'I’ll use everyday words from now on.',
  'tone formal': 'I’ll use more formal words from now on.',
  'self i': 'I’ll say “I”, rarely “we”, from now on.',
  'self we': 'I’ll say “we” as often as “I” from now on.',
};

/** The line a pick's end gives (DESIGN 6, "Two versions…"): "I'll use contractions from now on." */
export const learnedOf = (end: VoiceChoice): string =>
  Object.entries(end)
    .map(([trait, value]) => LEARNED[`${trait} ${value}`])
    .find((line) => line !== undefined) ?? '';

const NAMES = ['First version', 'Second version'] as const;

/**
 * A question's two versions to pick from, in the box's place (DESIGN 6, "Two versions, the first
 * three times"): each in a quiet block of its own, a passage a part, with "Use this one" under it.
 * The pick is a button, not a radio, as a radio group chooses as the arrow keys move, and a pick
 * changes how fillfree writes as them. Each block is a group named for its place, so its button
 * has that context.
 */
export function AskTwo({
  versions,
  going,
  onPick,
}: {
  versions: readonly [Version, Version];
  /** Whether an answer is on its way into the form: nothing is picked meanwhile. */
  going: boolean;
  onPick: (at: 0 | 1) => void;
}) {
  return (
    <div className={styles['two']}>
      {versions.map((version, at) => (
        <div key={NAMES[at]} role="group" aria-label={NAMES[at]} className={styles['version']}>
          <div className={styles['words']}>
            {version.words
              .split('\n')
              .map((line) => line.trim())
              .filter((line) => line !== '')
              .map((line, place) => (
                // A passage's place is all that tells it apart: two may read alike.
                <p key={place}>{line}</p>
              ))}
          </div>
          <Button
            variant="secondary"
            isDisabled={going}
            onPress={() => {
              onPick(at === 0 ? 0 : 1);
            }}
          >
            Use this one
          </Button>
        </div>
      ))}
    </div>
  );
}
