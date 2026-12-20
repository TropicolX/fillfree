import { useRef, type ReactNode } from 'react';
import {
  RadioButton,
  RadioField,
  RadioGroup,
  Tab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
  type PressEvent,
} from 'react-aria-components';
import styles from './tabs.module.css';

export interface TabItem {
  id: string;
  /** In sentence case: "Answers". */
  title: string;
  content: ReactNode;
}

/**
 * Tabs (DESIGN.md section 6): pills, the selected one filled in --primary with --on-primary words.
 * Arrow keys move between them, and each tab's panel follows it.
 */
export function Tabs({ label, tabs }: { label: string; tabs: readonly TabItem[] }) {
  return (
    <AriaTabs className={styles['tabs']}>
      <TabList className={styles['list']} aria-label={label}>
        {tabs.map((tab) => (
          <Tab key={tab.id} id={tab.id} className={styles['pill']}>
            {tab.title}
          </Tab>
        ))}
      </TabList>
      {tabs.map((tab) => (
        <TabPanel key={tab.id} id={tab.id} className={styles['panel']}>
          {tab.content}
        </TabPanel>
      ))}
    </AriaTabs>
  );
}

/**
 * A segmented control: one choice of a few, as pills in one track, the chosen one filled in
 * --primary with --on-primary words. It's a radio group: Tab lands on the chosen pill, or the
 * first where none is, and arrow keys choose.
 */
export function Segmented({
  label,
  options,
  value,
  onChange,
  onPressLit,
  describedBy,
}: {
  label: string;
  options: readonly { id: string; title: string }[];
  /** The lit pill's id; none is lit where it's undefined. */
  value: string | undefined;
  onChange: (id: string) => void;
  /** A press on the lit pill, which isn't a change, where pressing it means something. */
  onPressLit?: () => void;
  /** The id of a line that says more about the choice. */
  describedBy?: string;
}) {
  // Firefox also clicks a radio as Space comes up, which react-aria hears as a second press, a
  // virtual one, in the same task as the keyboard's: it's the same press, so it's heard once.
  const keyed = useRef(false);
  const pressed = (id: string, { pointerType }: PressEvent) => {
    if (pointerType === 'virtual' && keyed.current) return;
    keyed.current = pointerType === 'keyboard';
    if (keyed.current) {
      setTimeout(() => {
        keyed.current = false;
      }, 0);
    }
    if (id === value) onPressLit?.();
  };
  return (
    <RadioGroup
      className={styles['track']}
      aria-label={label}
      {...(describedBy === undefined ? {} : { 'aria-describedby': describedBy })}
      orientation="horizontal"
      value={value ?? null}
      onChange={onChange}
    >
      {options.map((option) => (
        <RadioField
          key={option.id}
          value={option.id}
          {...(onPressLit === undefined
            ? {}
            : {
                onPress: (event: PressEvent) => {
                  pressed(option.id, event);
                },
              })}
        >
          <RadioButton className={styles['pill']}>{option.title}</RadioButton>
        </RadioField>
      ))}
    </RadioGroup>
  );
}
