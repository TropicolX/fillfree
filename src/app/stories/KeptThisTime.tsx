import { useId } from 'react';
import type { StoryFields } from '../../bank/entry';
import { factsKept, nameOf } from './story-rows';
import styles from './stories.module.css';

/**
 * The stories a way in has kept so far, the newest first, beside the card that asks for the next
 * (DESIGN 7, "A way in moves, and shows what it makes"): each as its row in "Your stories" will
 * have it, but not a link, as opening one would leave the way.
 */
export function KeptThisTime({ stories }: { stories: readonly StoryFields[] }) {
  const heading = useId();
  return (
    <section className={styles['keptNow']} aria-labelledby={heading} data-glide-rows>
      <h3 id={heading} className={styles['title']}>
        Kept this time
      </h3>
      <ul className={styles['list']} data-glide-rows>
        {stories.map((story, at) => (
          // Each keeps its row as newer ones come over it.
          <li key={stories.length - at} className={styles['keptRow']}>
            <span className={styles['story']}>{nameOf(story)}</span>
            <span className={styles['meta']}>{factsKept(story.facts.length)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
