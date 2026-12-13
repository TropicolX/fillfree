import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  Link,
  type ButtonProps as AriaButtonProps,
  type LinkProps,
} from 'react-aria-components';
import styles from './button.module.css';

/**
 * primary: the one main action in a panel (full width in its footer).
 * secondary: everything else in a panel.
 * cta: the call to action on a brand ground.
 * stop: stops the agent; shown whenever it works (DESIGN.md section 6).
 * answer: an answer in a "One for you" card.
 * chatgpt: OpenAI's "Continue with ChatGPT" (ChatGptButton), in OpenAI's colours.
 * link: a quieter action that reads as a link ("Skip for now"; "restore a backup" on the welcome), still a full
 * 44px target.
 */
export type ButtonVariant =
  'primary' | 'secondary' | 'cta' | 'stop' | 'answer' | 'chatgpt' | 'link';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'style' | 'children'> {
  variant: ButtonVariant;
  children: ReactNode;
  /** For moving focus to it after something the person did, such as connecting. */
  ref?: Ref<HTMLButtonElement>;
}

/** A pill button. React Aria gives it hover, press and keyboard focus states that behave the same
 * for mouse, touch and keyboard. */
export function Button({ variant, children, ...props }: ButtonProps) {
  return (
    <AriaButton {...props} className={[styles['button'], styles[variant]].join(' ')}>
      {variant === 'stop' && (
        <svg className={styles['stopMark']} viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1" y="1" width="10" height="10" rx="3" />
        </svg>
      )}
      {/* A link's focus ring hugs its words, so they get a box of their own. */}
      {variant === 'link' ? <span className={styles['words']}>{children}</span> : children}
    </AriaButton>
  );
}

export interface ButtonLinkProps extends Omit<LinkProps, 'className' | 'style' | 'children'> {
  variant: 'primary' | 'secondary' | 'cta' | 'link';
  children: ReactNode;
  /** For moving focus to it after something the person did, such as a request that failed. */
  ref?: Ref<HTMLAnchorElement>;
}

/**
 * A link that looks as a button does, for a way that goes somewhere: an email, a page elsewhere, or
 * another page of fillfree's. It's still a link, so it can be opened in a new tab or copied.
 */
export function ButtonLink({ variant, children, ...props }: ButtonLinkProps) {
  return (
    <Link {...props} className={[styles['button'], styles[variant]].join(' ')}>
      {variant === 'link' ? <span className={styles['words']}>{children}</span> : children}
    </Link>
  );
}
