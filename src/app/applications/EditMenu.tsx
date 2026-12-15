import { Button as AriaButton } from 'react-aria-components';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import styles from './application.module.css';

/**
 * A row's menu on its right, a quiet "more" mark named "More: <what the row is>", with "Edit" and
 * "Delete": on a next step and on a contact.
 */
export function EditMenu({
  named,
  onEdit,
  onDelete,
}: {
  /** What the row is, as its button's name says: a step's words, a contact's name. */
  named: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <MenuTrigger>
      <AriaButton className={styles['more']} aria-label={`More: ${named}`} data-more>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="18.5" cy="12" r="1.75" />
        </svg>
      </AriaButton>
      <Menu
        label={`More: ${named}`}
        align="end"
        items={[
          { id: 'edit', label: 'Edit' },
          { id: 'delete', label: 'Delete' },
        ]}
        onAction={(picked) => {
          if (picked === 'edit') onEdit();
          else onDelete();
        }}
      />
    </MenuTrigger>
  );
}
