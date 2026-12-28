import { Button } from '../../ui/components/Button';
import styles from './feed.module.css';

/**
 * Over a search's jobs (DESIGN 7, "A company by its name"): what's to say of the company that's
 * called what was typed, where the words found others' jobs too, and the way to its own.
 */
export function OfCompany({ says, onShow }: { says: string; onShow?: (() => void) | undefined }) {
  return (
    <div className={styles['ofCompany']} data-glide data-fades-out>
      <p className={styles['range']}>{`${says}.`}</p>
      {onShow !== undefined && (
        <Button variant="link" onPress={onShow}>
          Show only theirs
        </Button>
      )}
    </div>
  );
}
