import { Button } from '../../ui/components/Button';
import { elsewhereWords } from './jobs-count';
import styles from './feed.module.css';

/**
 * After a search's last page (DESIGN 7, "Every job there is"): how many more it finds in countries
 * they don't look in, and the way to see them with the rest.
 */
export function MoreElsewhere({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <div className={styles['elsewhere']} data-glide data-fades-out>
      <p className={styles['range']}>{`${elsewhereWords(count, ' more')}.`}</p>
      <Button variant="link" onPress={onShow}>
        Show them
      </Button>
    </div>
  );
}
