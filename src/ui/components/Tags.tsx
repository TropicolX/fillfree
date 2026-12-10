import { Button as AriaButton, Tag, TagGroup, TagList } from 'react-aria-components';
import styles from './tags.module.css';

/** A tag: what it stands for, and its name as shown. */
export interface TagItem {
  id: string;
  name: string;
}

/**
 * Short values side by side, each the person can remove: with its own "remove" button, named for
 * it ("Remove Figma") for those who move from button to button, or with Delete on a focused tag,
 * as React Aria's tag group gives.
 */
export function RemovableTags({
  label,
  items,
  onRemove,
}: {
  label: string;
  items: readonly TagItem[];
  onRemove: (ids: ReadonlySet<string>) => void;
}) {
  return (
    <TagGroup
      aria-label={label}
      onRemove={(keys) => {
        onRemove(new Set([...keys].map(String)));
      }}
    >
      <TagList className={styles['tags']} items={items}>
        {(item) => (
          <Tag id={item.id} textValue={item.name} className={styles['tag']}>
            {item.name}
            {/* React Aria names it with this label and then the tag's own name ("Remove Radar"). The
                label is ours, as its own would be in the browser's language, not fillfree's. */}
            <AriaButton slot="remove" className={styles['remove']} aria-label="Remove">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </AriaButton>
          </Tag>
        )}
      </TagList>
    </TagGroup>
  );
}
