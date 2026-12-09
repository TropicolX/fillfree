import type { ReactNode } from 'react';
import {
  Dialog as AriaDialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
import styles from './overlay.module.css';

export { DialogTrigger };

type Content = ReactNode | ((options: { close: () => void }) => ReactNode);

interface OverlayProps {
  /** Names the dialog for screen readers, and heads it. */
  title: string;
  children: Content;
  /** A press on the scrim closes it too. Escape always does. */
  dismissable?: boolean;
  /** Shown above the title, such as a partner's logo. */
  mark?: ReactNode;
  /** For one that opens without a trigger: whether it shows, and what to do when it closes. */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

/**
 * A dialog (DESIGN.md section 6): a panel with the 24px radius and --panel-shadow, over the scrim.
 * Focus moves in and stays in until it closes, then goes back to what opened it.
 */
export function Dialog(props: OverlayProps) {
  return <Overlay {...props} kind="dialog" />;
}

/** A sheet: the same panel, anchored to the bottom edge, for longer content. */
export function Sheet(props: OverlayProps) {
  return <Overlay {...props} kind="sheet" />;
}

function Overlay({
  kind,
  title,
  children,
  dismissable = true,
  mark,
  isOpen,
  onOpenChange,
}: OverlayProps & { kind: 'dialog' | 'sheet' }) {
  return (
    <ModalOverlay
      className={styles[`${kind}Scrim`]}
      isDismissable={dismissable}
      {...(isOpen === undefined ? {} : { isOpen })}
      {...(onOpenChange === undefined ? {} : { onOpenChange })}
    >
      <Modal className={styles[kind]}>
        <AriaDialog className={styles['content']}>
          {({ close }) => (
            <>
              {mark}
              <Heading slot="title" className={styles['title']}>
                {title}
              </Heading>
              {typeof children === 'function' ? children({ close }) : children}
            </>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

/** The row of actions at the end of a dialog or sheet. */
export function OverlayActions({ children }: { children: ReactNode }) {
  return <div className={styles['actions']}>{children}</div>;
}
