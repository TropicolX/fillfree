import { useSyncExternalStore } from 'react';
import { Button, ButtonLink } from '../ui/components/Button';
import styles from './ask-card.module.css';
import type { RailAsk } from './rail-ask';

/**
 * The rail's ask (DESIGN 7, "The two asks"): one sentence and its two actions, on a card under
 * the rail's pages. Either action closes it for good. It's in a polite live region, so a screen
 * reader hears it as it appears, and nothing takes focus.
 */
export function AskCard({ ask, closed }: { ask: RailAsk; closed: () => void }) {
  const showing = useSyncExternalStore(ask.subscribe, ask.showing);
  const answer = () => {
    ask.answered();
    closed();
  };
  return (
    <div className={styles['place']} aria-live="polite">
      {showing !== undefined && (
        <section className={styles['card']} aria-label="From fillfree">
          <p className={styles['words']}>
            If fillfree has been useful, a rating on {showing.store} helps other people find it.
          </p>
          <ButtonLink
            variant="secondary"
            href={showing.listing}
            target="_blank"
            rel="noreferrer"
            onPress={answer}
          >
            Rate fillfree
          </ButtonLink>
          <Button variant="link" onPress={answer}>
            No thanks
          </Button>
        </section>
      )}
    </div>
  );
}
