import type { ReactNode } from 'react';
import {
  Header,
  Menu as AriaMenu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
  Tooltip as AriaTooltip,
  TooltipTrigger,
} from 'react-aria-components';
import styles from './menu.module.css';

export { MenuTrigger, TooltipTrigger };

export interface MenuAction {
  id: string;
  /** What it does: "Save the job". */
  label: string;
}

/** Actions under a heading of their own, for a menu that holds two kinds. */
export interface MenuGroup {
  title: string;
  items: readonly MenuAction[];
}

/**
 * A menu of actions in a floating panel, opened from the button before it in a `<MenuTrigger>`.
 * Arrow keys move through it, Enter picks, and Escape closes it and gives focus back. `items`
 * are one list; `groups` put them under headings, which screen readers announce with each group.
 */
export function Menu({
  label,
  items,
  onAction,
}: {
  /** Names the menu for screen readers. */
  label: string;
  items: readonly MenuAction[] | readonly MenuGroup[];
  onAction: (id: string) => void;
}) {
  const item = ({ id, label: words }: MenuAction) => (
    <MenuItem key={id} id={id} className={styles['item']} textValue={words}>
      {words}
    </MenuItem>
  );
  return (
    <Popover className={styles['popover']} placement="bottom start">
      <AriaMenu
        className={styles['menu']}
        aria-label={label}
        onAction={(key) => {
          onAction(String(key));
        }}
      >
        {items.map((entry) =>
          'items' in entry ? (
            <MenuSection key={entry.title} className={styles['group']}>
              <Header className={styles['heading']}>{entry.title}</Header>
              {entry.items.map(item)}
            </MenuSection>
          ) : (
            item(entry)
          ),
        )}
      </AriaMenu>
    </Popover>
  );
}

/**
 * A few words that say more about the control before it in a `<TooltipTrigger>`, shown on hover and
 * on keyboard focus. Never the only place something is said.
 */
export function Tooltip({ children }: { children: ReactNode }) {
  return (
    <AriaTooltip className={styles['tooltip']} offset={6}>
      {children}
    </AriaTooltip>
  );
}
