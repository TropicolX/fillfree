import { ActivityLog } from '../../ui/components/ActivityLog';
import { PanelLogo } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { OneForYou } from '../../ui/components/OneForYou';
import { FitScore, Progress, Steps } from '../../ui/components/Progress';
import styles from './side-panel.module.css';
import { DOT } from '../../lib/text';

const noop = () => undefined;

/** The reference's side panel during an application, built from fillfree's components. */
export function SidePanelSample() {
  return (
    <main className={styles['stage']}>
      <section className={styles['panel']} aria-label="Side panel">
        <header className={styles['header']}>
          <PanelLogo />
          <Button variant="stop" compact onPress={noop}>
            Stop
          </Button>
        </header>
        <div className={styles['heading']}>
          <div className={styles['headingText']}>
            <span className={styles['eyebrow']}>{`Applying${DOT}Parcel`}</span>
            <h2 className={styles['title']}>Product Designer</h2>
            <span className={styles['meta']}>{`Remote${DOT}via Lever`}</span>
          </div>
          <FitScore score={82} strong />
        </div>
        <div className={styles['progress']}>
          <Progress
            headline="Halfway there."
            detail="3 of 5 questions answered."
            segments={['done', 'done', 'current', 'upcoming']}
          />
          <Steps
            steps={[
              { label: 'Contact details', state: 'done' },
              { label: 'Resume & cover letter', state: 'done' },
              { label: 'Questions', state: 'current' },
              { label: 'Review', state: 'upcoming' },
            ]}
          />
        </div>
        <div className={styles['card']}>
          <OneForYou
            question="Will you now or in the future require visa sponsorship?"
            answers={['Yes', 'No']}
            onAnswer={noop}
          />
        </div>
        <div className={styles['log']}>
          <ActivityLog
            entries={[
              { id: 'email', icon: 'done', text: 'Filled your email', time: '14:02' },
              { id: 'phone', icon: 'done', text: 'Filled your phone', time: '14:02' },
              { id: 'resume', icon: 'attached', text: 'Attached resume.pdf', time: '14:02' },
              { id: 'why', icon: 'writing', text: 'Writing “why Parcel?”', time: 'Now' },
            ]}
          />
        </div>
        <footer className={styles['footer']}>
          <Button variant="primary" onPress={noop}>
            Review before submit
          </Button>
          <p className={styles['caption']}>You’ll see every answer before anything is sent.</p>
        </footer>
      </section>
    </main>
  );
}
