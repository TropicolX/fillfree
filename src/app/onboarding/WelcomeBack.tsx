import { useEffect, useId, useRef } from 'react';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at, type Stagger } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import type { Restored } from './restore';
import rows from './so-far.module.css';
import { broughtBack } from './welcome-back-words';
import own from './welcome-back.module.css';
import styles from './welcome.module.css';
import set from './you-are-set.module.css';

/** Someone's things as a restore left them: whose, and how many of each. */
export interface Back {
  /** Their first name as they wrote it, or nothing. */
  name: string;
  restored: Restored;
  /** Whether an AI of theirs has to be connected again. */
  mustReconnect: boolean;
}

/**
 * What the welcome turns into once a backup is restored: "you're set" for someone who has been
 * here, with their name, what came back in the slab, each row swept in on the highlighter, and the
 * way on. A backup has no keys and no sign-ins in it, so it says to connect their AI again where it
 * had one.
 */
export function WelcomeBack({
  back: { name, restored, mustReconnect },
  onDashboard,
}: {
  back: Back;
  onDashboard: () => void;
}) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEnterToContinue(onDashboard, true);
  const came = broughtBack(restored);
  return (
    <div className={styles['welcome']} data-surface="brand">
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <div className={`${styles['stage'] ?? ''} ${set['centred'] ?? ''}`}>
        <main className={styles['main']}>
          <div className={styles['intro']}>
            <h1
              ref={heading}
              tabIndex={-1}
              className={`${styles['hero'] ?? ''} ${moment['up'] ?? ''}`}
            >
              welcome <Highlighter sweepAt={0}>back.</Highlighter>
            </h1>
            <p
              className={`${styles['lead'] ?? ''} ${own['lead'] ?? ''} ${moment['up'] ?? ''}`}
              {...at(1)}
            >
              your backup is restored{name === '' ? '' : `, ${name}`}.{' '}
              <span className={own['next']}>pick up where you left off.</span>
            </p>
          </div>
          <div className={`${styles['start'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
            <div className={styles['actions']}>
              <Button variant="cta" onPress={onDashboard}>
                open the dashboard
              </Button>
            </div>
            {mustReconnect && (
              <span className={`${styles['note'] ?? ''} ${own['note'] ?? ''}`}>
                keys and sign-ins aren’t in a backup. connect your ai again in settings.
              </span>
            )}
          </div>
        </main>
        {came.length > 0 && (
          <div className={`${set['record'] ?? ''} ${moment['up'] ?? ''}`} {...at(3)}>
            <section className={rows['soFar']} aria-labelledby={title} data-card="" data-counts="">
              <p className={rows['title']}>
                <span id={title}>Your backup</span>
              </p>
              <dl className={rows['rows']}>
                {came.map(({ label, count }, index) => (
                  <div key={label} className={rows['row']}>
                    <dt className={rows['label']}>
                      <span
                        className={`${rows['marker'] ?? ''} ${moment['pop'] ?? ''}`}
                        {...at((5 + index) as Stagger)}
                        data-state="done"
                        aria-hidden="true"
                      >
                        <svg viewBox="0 0 24 24" strokeWidth="3.5">
                          <path
                            d="M5 12.5l4.5 4.5L19 7.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      {label}
                    </dt>
                    <dd className={rows['value']}>
                      <Highlighter size="label" sweepAt={(5 + index) as Stagger}>
                        {figure(count)}
                      </Highlighter>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
