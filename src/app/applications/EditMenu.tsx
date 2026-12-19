import { MoreMenu } from '../../ui/components/Menu';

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
    <MoreMenu
      label={`More: ${named}`}
      items={[
        { id: 'edit', label: 'Edit' },
        { id: 'delete', label: 'Delete' },
      ]}
      onAction={(picked) => {
        if (picked === 'edit') onEdit();
        else onDelete();
      }}
    />
  );
}
