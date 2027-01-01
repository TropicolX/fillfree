import type { ReactNode } from 'react';
import { PanelLogo } from '../../ui/components/Brand';
import { Waiting } from '../../ui/components/Waiting';
import desk from './desk.module.css';
import { OwnPaper } from './OwnPaper';
import styles from './onboarding.module.css';
import step from './step.module.css';

/** A page of setup's that isn't one of its steps: the logo, and what it says, on the same wall. */
export function SetupPage({ children }: { children: ReactNode }) {
  return (
    <div className={step['page']}>
      <header>
        <PanelLogo wall />
      </header>
      <main className={styles['panel']}>{children}</main>
    </div>
  );
}

/** Setup while what's kept is read, as it opens: its wall and its paper, never a blank page. */
export const Opening = () => (
  <div className={step['page']}>
    <header>
      <PanelLogo wall />
    </header>
    <main className={step['two']}>
      <div className={step['words']}>
        <Waiting>Opening setup</Waiting>
      </div>
      <div className={step['desk']} data-as="picture" aria-hidden="true">
        <OwnPaper className={desk['own']} isComing isStill />
      </div>
    </main>
  </div>
);
