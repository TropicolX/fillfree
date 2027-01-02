import { ButtonLink } from '../../ui/components/Button';
import styles from './late-unread.module.css';
import { addressOf } from './steps';

/**
 * A resume that couldn't be read once they had gone on: said on the step they're on, under its bar,
 * with the way to give another. It sits in the room over the title, so nothing moves as it comes. On
 * the step where it failed (`isNews`) it's said aloud too.
 */
export const LateUnread = ({ isNews }: { isNews: boolean }) => (
  <div className={styles['late']}>
    <p role={isNews ? 'alert' : undefined}>fillfree couldn’t read your resume.</p>
    <ButtonLink variant="link" href={addressOf('resume')}>
      Try another file
    </ButtonLink>
  </div>
);
