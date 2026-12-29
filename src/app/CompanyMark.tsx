import type { LogoOf } from '../job-board/logo-packs';
import { useCompanyLogo } from './company-logos';
import { initialsOf } from './feed/initials';
import styles from './company-mark.module.css';

/**
 * A company's logo on its tile, or its initials where there's none: beside a job in the feed, and
 * smaller on an application's card on the board. Hidden from screen readers, as the company's
 * name is said beside it.
 */
export function CompanyMark({ of, size = 'row' }: { of: LogoOf; size?: 'row' | 'card' }) {
  const { image, isComing, wasAwaited } = useCompanyLogo(of);
  return (
    <span
      className={styles['mark']}
      data-size={size}
      data-has={isComing ? 'nothing-yet' : image === undefined ? 'initials' : 'logo'}
      aria-hidden="true"
    >
      {initialsOf(of.company)}
      {image !== undefined && (
        <img className={styles['logo']} src={image} alt="" data-awaited={wasAwaited || undefined} />
      )}
    </span>
  );
}
