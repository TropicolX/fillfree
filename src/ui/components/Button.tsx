import { useContext, useEffect, useId, type ReactNode, type Ref } from 'react';
import {
  Button as AriaButton,
  Link,
  VisuallyHidden,
  type ButtonProps as AriaButtonProps,
  type LinkProps,
} from 'react-aria-components';
import { Filling } from './Brand';
import styles from './button.module.css';
import { DrawnCheck } from './DrawnCheck';
import { useLongWait } from './long-wait';
import { NeedsHere } from './needs-here';
import taking from './taking.module.css';

/**
 * primary: the one main action in a panel (full width in its footer).
 * secondary: everything else in a panel.
 * cta: the call to action on a brand ground.
 * stop: stops the agent; shown whenever it works (DESIGN.md section 6).
 * answer: an answer in a "One for you" card.
 * chatgpt: OpenAI's "Continue with ChatGPT" (ChatGptButton), in OpenAI's colours.
 * claude: "Continue with Claude" (ClaudeButton), in the same black or white.
 * link: a quieter action that reads as a link ("Skip for now"; "restore a backup" on the welcome), still a full
 * 44px target.
 */
export type ButtonVariant =
  'primary' | 'secondary' | 'cta' | 'stop' | 'answer' | 'chatgpt' | 'claude' | 'link';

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
  /** A screen's one main press, as setup's are. */
  big?: boolean;
  /** In a panel's header: drawn short, so it keeps the header's inset, its target still 44px. */
  compact?: boolean;
  /**
   * What it says while what it started is under way (`isPending`): "Saving", beside the mark filling
   * in. It's shown once that's gone on 300ms (`useLongWait`) and is the button's name at once.
   */
  working?: string;
  /** What it says once that's done (`isDone`): "Saved", after a check that draws itself. */
  done?: string;
  isDone?: boolean;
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

/** The mark as it's drawn in each kind of button: by the button's fill, or a link's ground. */
const markOn = (variant: ButtonVariant) =>
  variant === 'primary' ? 'fill' : variant === 'link' ? undefined : 'pill';

type Working = Pick<ButtonProps, 'variant' | 'children' | 'working' | 'done'> & {
  isPending: boolean;
  isDone: boolean;
};

/**
 * Which of its words a working button is named by, and which it shows: a wait is named at once, for
 * a screen reader told of the press, and shown once it's gone on a while.
 */
function useFace({ working, done, isPending, isDone }: Working) {
  const long = useLongWait(isPending);
  const named =
    isDone && done !== undefined ? 'done' : isPending && working !== undefined ? 'working' : 'idle';
  return { named, shown: named === 'working' && !long ? 'idle' : named } as const;
}

/**
 * What a button that works says: its words, what it's doing, and that it's done. The three share
 * one place, so it's as wide as the widest from the start and never jumps, and the next comes up
 * from under as the last leaves. Only the words it shows are the button's: the others are drawn for
 * their room and nothing reads them, or finds them by their text.
 */
function Faces(props: Working) {
  const { variant, children, working, done } = props;
  const { named, shown } = useFace(props);
  const face = (is: typeof named, words: ReactNode, before?: ReactNode) => {
    const isOnlyRoom = is !== shown && typeof words === 'string';
    return (
      <span
        className={styles['said']}
        aria-hidden={is === shown && is === named ? undefined : true}
        data-room={isOnlyRoom ? words : undefined}
        // Where it stands: what's been said goes up, and what's still to come waits under it.
        data-at={is === shown ? 'here' : is === 'idle' || shown === 'done' ? 'gone' : 'next'}
      >
        {before}
        {isOnlyRoom ? null : words}
      </span>
    );
  };
  return (
    <span className={styles['faces']}>
      {face('idle', children)}
      {working !== undefined &&
        face(
          'working',
          working,
          // Out of sight, only its room: nothing runs that can't be seen.
          shown === 'working' ? (
            <Filling on={markOn(variant)} />
          ) : (
            <span className={styles['markRoom']} />
          ),
        )}
      {done !== undefined &&
        // A new check as it's done, so that's when it's drawn.
        face('done', done, <DrawnCheck key={String(shown === 'done')} />)}
      {named !== shown && <VisuallyHidden>{working}</VisuallyHidden>}
    </span>
  );
}

/**
 * The same for a link, which has no fill to cut the words to: one takes the other's place, and its
 * focus ring is round the one it has.
 */
function LinkFaces(props: Working) {
  const { children, working, done } = props;
  const { named, shown } = useFace(props);
  return (
    <span data-words data-said={shown} className={styles['linkFace']} key={shown}>
      {shown === 'done' ? (
        <>
          <DrawnCheck />
          {done}
        </>
      ) : shown === 'working' ? (
        <>
          <Filling />
          {working}
        </>
      ) : named === 'working' ? (
        <>
          <span aria-hidden="true">{children}</span>
          <VisuallyHidden>{working}</VisuallyHidden>
        </>
      ) : (
        children
      )}
    </span>
  );
}

/** A pill button. React Aria gives it hover, press and keyboard focus states that behave the same
 * for mouse, touch and keyboard. */
export function Button({
  variant,
  destructive = false,
  inLine = false,
  picked = false,
  compact = false,
  big = false,
  working,
  done,
  isDone = false,
  children,
  id,
  ...props
}: ButtonProps) {
  const Said = variant === 'link' ? LinkFaces : Faces;
  const own = useId();
  const buttonId = id ?? own;
  useSaidWithButton(buttonId, props['aria-labelledby'] !== undefined);
  const needs = useContext(NeedsHere);
  const describedBy = [props['aria-describedby'], needs].filter(Boolean).join(' ');
  return (
    <AriaButton
      {...props}
      {...(describedBy === '' ? {} : { 'aria-describedby': describedBy })}
      id={buttonId}
      className={[
        styles['button'],
        styles[variant],
        destructive ? styles['destructive'] : '',
        inLine ? styles['inLine'] : '',
        picked ? `${styles['picked'] ?? ''} ${taking['taking'] ?? ''}` : '',
        compact ? styles['compact'] : '',
        big ? styles['big'] : '',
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
      ) : working !== undefined || done !== undefined ? (
        <Said
          variant={variant}
          working={working}
          done={done}
          isPending={props.isPending ?? false}
          isDone={isDone}
        >
          {children}
        </Said>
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
  /** A screen's one main press, as a button's. */
  big?: boolean;
}

/**
 * A link that looks as a button does, for a way that goes somewhere: an email, a page elsewhere, or
 * another page of fillfree's. It's still a link, so it can be opened in a new tab or copied.
 */
export function ButtonLink({
  variant,
  children,
  inLine = false,
  big = false,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      {...props}
      className={[
        styles['button'],
        styles[variant],
        inLine ? styles['inLine'] : '',
        big ? styles['big'] : '',
      ].join(' ')}
    >
      {variant === 'link' ? <span data-words>{children}</span> : children}
    </Link>
  );
}
