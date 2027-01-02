import type { ReactNode, Ref } from 'react';
import styles from './asked.module.css';

/**
 * The most characters of a question set as a headline, about four lines in the narrowest panel: past
 * it, it's read, not glanced at.
 */
const HEADLINE = 80;

/** Whose the question is, a label over it: "One for you", or what it's about. */
export function ForYou({
  as: Tag = 'p',
  id,
  children = 'One for you',
}: {
  as?: 'p' | 'h3';
  id?: string;
  children?: string;
}) {
  return (
    <Tag id={id} className={styles['forYou']}>
      <span>{children}</span>
    </Tag>
  );
}

/**
 * A question on a card that asks for the person, in the form's own words, as the card's headline
 * (DESIGN 7, "A question gets the panel's room"): a long one in the text face, to be read.
 */
export function Asked({
  as: Tag = 'h2',
  id,
  heading,
  answered = false,
  children,
}: {
  as?: 'h2' | 'h3' | 'p';
  id?: string;
  /** Where focus goes as the question comes. */
  heading?: Ref<HTMLHeadingElement>;
  /**
   * Whether it's being answered in steps, each with its own question: then the step's is the
   * headline, and this the line over it.
   */
  answered?: boolean;
  children: string;
}): ReactNode {
  return (
    <Tag
      id={id}
      ref={heading}
      tabIndex={heading === undefined ? undefined : -1}
      className={styles['asked']}
      data-answered={answered || undefined}
      data-long={children.length > HEADLINE || undefined}
    >
      {children}
    </Tag>
  );
}
