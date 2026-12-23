import type { ReactNode } from 'react';
import {
  Button as AriaButton,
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

/** How far a menu opens from its trigger, in px (DESIGN 6, "Menus"). */
const MENU_GAP = 8;

/**
 * A menu of actions in a floating panel, opened from the button before it in a `<MenuTrigger>`.
 * Arrow keys move through it, Enter picks, and Escape closes it and gives focus back. `items`
 * are one list; `groups` put them under headings, which screen readers announce with each group.
 * It opens under its trigger, lined up with the trigger's start edge, or with its end where the
 * trigger ends its row, so it hangs under what it belongs to; above it where there's no room. It
 * keeps a gap from its trigger, but where the trigger has room of its own round its mark.
 */
export function Menu({
  label,
  items,
  onAction,
  align = 'start',
  gap = MENU_GAP,
  current,
}: {
  /** Names the menu for screen readers. */
  label: string;
  items: readonly MenuAction[] | readonly MenuGroup[];
  onAction: (id: string) => void;
  /** The trigger's edge the menu lines up with: its end, where the trigger ends its row. */
  align?: 'start' | 'end';
  /** How far it opens from its trigger, in px. */
  gap?: number;
  /**
   * In a menu of places something can go, the one it's in: in its place among the rest, marked
   * "now" with a select's check, and not to be picked (DESIGN.md section 6, "Menus").
   */
  current?: string;
}) {
  const item = ({ id, label: words }: MenuAction) =>
    id === current ? (
      <MenuItem
        key={id}
        id={id}
        className={`${styles['item']} ${styles['current']}`}
        textValue={words}
        isDisabled
      >
        <span className={styles['words']}>{words}</span> <span className={styles['now']}>now</span>
        <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="2.5" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </MenuItem>
    ) : (
      <MenuItem key={id} id={id} className={styles['item']} textValue={words}>
        {words}
      </MenuItem>
    );
  return (
    <Popover
      className={styles['popover']}
      placement={align === 'end' ? 'bottom end' : 'bottom start'}
      offset={gap}
    >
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
 * A quiet "more" mark, three dots, at the end of what it belongs to, opening a `Menu` of what's
 * rarer to do with it, lined up with the mark's end and right on its target's edge: the target has
 * room round the dots already, and a gap more began the menu halfway down the line under it, cutting
 * its letters across. `label` names both, "More: <what it is>".
 * Marked `data-more`, so focus can be given back to it when what it opened is done.
 */
export function MoreMenu({
  label,
  items,
  onAction,
}: {
  label: string;
  items: readonly MenuAction[];
  onAction: (id: string) => void;
}) {
  return (
    <MenuTrigger>
      <AriaButton className={styles['more']} aria-label={label} data-more>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="18.5" cy="12" r="1.75" />
        </svg>
      </AriaButton>
      <Menu label={label} align="end" gap={0} items={items} onAction={onAction} />
    </MenuTrigger>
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
