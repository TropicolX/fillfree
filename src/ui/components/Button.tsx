import { useEffect, useId, type ReactNode, type Ref } from 'react';
import {
  Button as AriaButton,
  Link,
  type ButtonProps as AriaButtonProps,
  type LinkProps,
} from 'react-aria-components';
import styles from './button.module.css';
import taking from './taking.module.css';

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
  /**
   * It deletes what can't come back, after asking: a secondary one's words and edge in the
   * destructive red, a primary one's fill.
   */
  destructive?: boolean;
  children: ReactNode;
  /** For moving focus to it after something the person did, such as connecting. */
  ref?: Ref<HTMLButtonElement>;
  /** A link that ends a line of words, in the line's size, as `ButtonLink`'s can be. */
  inLine?: boolean;
  /** An answer just pressed, going in: its fill sweeps in, and it keeps its colour while it goes. */
  picked?: boolean;
  /** In a panel's header: drawn short, so it keeps the header's inset, its target still 44px. */
  compact?: boolean;
}

/**
 * React Aria says a pending button aloud by pointing its live region at the button's id (and its
 * progress bar's, where an aria-label names the button), a message kept seven seconds; the
 * region's first is put there 100 ms after it's said. A button that goes once its work is done,
 * as "Save this job" does, would leave it pointing at nothing: an image with no name in the page
 * (axe's role-img-alt). Its messages go with it, and one that comes after goes as it comes, before
 * anything reads it. A button named by another element is left alone: that element may still be
 * there.
 */
function useSaidWithButton(id: string, named: boolean) {
  useEffect(() => {
    if (named) return undefined;
    const forget = () => {
      for (const said of document.querySelectorAll(
        `[data-live-announcer] [aria-labelledby~="${CSS.escape(id)}"]`,
      )) {
        said.remove();
      }
    };
    return () => {
      forget();
      // The region is in the page from its first message on, so with none there's nothing to say.
      const region = document.querySelector('[data-live-announcer]');
      if (region === null) return;
      const late = new MutationObserver(forget);
      late.observe(region, { childList: true, subtree: true });
      setTimeout(() => {
        late.disconnect();
      }, 200);
    };
  }, [id, named]);
}

/** A pill button. React Aria gives it hover, press and keyboard focus states that behave the same
 * for mouse, touch and keyboard. */
export function Button({
  variant,
  destructive = false,
  inLine = false,
  picked = false,
  compact = false,
  children,
  id,
  ...props
}: ButtonProps) {
  const own = useId();
  const buttonId = id ?? own;
  useSaidWithButton(buttonId, props['aria-labelledby'] !== undefined);
  return (
    <AriaButton
      {...props}
      id={buttonId}
      className={[
        styles['button'],
        styles[variant],
        destructive ? styles['destructive'] : '',
        inLine ? styles['inLine'] : '',
        picked ? `${styles['picked'] ?? ''} ${taking['taking'] ?? ''}` : '',
        compact ? styles['compact'] : '',
      ]
        .join(' ')
        .trim()}
    >
      {variant === 'stop' && (
        <svg className={styles['stopMark']} viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1" y="1" width="10" height="10" rx="3" />
        </svg>
      )}
      {variant === 'answer' ? (
        <span className={`${styles['face'] ?? ''} ${picked ? (taking['letters'] ?? '') : ''}`}>
          {children}
        </span>
      ) : variant === 'link' ? (
        // A link shows focus on its words, not round its 44px target (base.css), so they get a box.
        <span data-words>{children}</span>
      ) : (
        children
      )}
    </AriaButton>
  );
}

export interface ButtonLinkProps extends Omit<LinkProps, 'className' | 'style' | 'children'> {
  variant: 'primary' | 'secondary' | 'cta' | 'link';
  children: ReactNode;
  /** For moving focus to it after something the person did, such as a request that failed. */
  ref?: Ref<HTMLAnchorElement>;
  /** A link that ends a line of words: in the line's size, not the buttons'. */
  inLine?: boolean;
}

/**
 * A link that looks as a button does, for a way that goes somewhere: an email, a page elsewhere, or
 * another page of fillfree's. It's still a link, so it can be opened in a new tab or copied.
 */
export function ButtonLink({ variant, children, inLine = false, ...props }: ButtonLinkProps) {
  return (
    <Link
      {...props}
      className={[styles['button'], styles[variant], inLine ? styles['inLine'] : ''].join(' ')}
    >
      {variant === 'link' ? <span data-words>{children}</span> : children}
    </Link>
  );
}
