import type { CompanyNamed } from '../../job-board/job-list';
import { Button } from '../../ui/components/Button';
import { hasOpen } from './jobs-count';
import styles from './feed.module.css';

/**
 * Over a search's jobs (DESIGN 7, "A company by its name"): that a company is called what was typed,
 * where the words found others' jobs too, and the way to its own.
 */
export function OnlyTheirs({ company, onShow }: { company: CompanyNamed; onShow: () => void }) {
  return (
    <div className={styles['onlyTheirs']} data-glide data-fades-out>
      <p className={styles['range']}>{`${hasOpen(company)}.`}</p>
      <Button variant="link" onPress={onShow}>
        Show only theirs
      </Button>
    </div>
  );
}
