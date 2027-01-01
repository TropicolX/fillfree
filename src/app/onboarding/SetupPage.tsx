import type { ReactNode } from 'react';
import { PanelLogo } from '../../ui/components/Brand';
import styles from './onboarding.module.css';

/** A page of setup's that isn't one of its steps: the logo, and what it says on a sheet. */
export function SetupPage({ children }: { children: ReactNode }) {
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <PanelLogo />
      </header>
      <main className={styles['panel']}>{children}</main>
    </div>
  );
}
