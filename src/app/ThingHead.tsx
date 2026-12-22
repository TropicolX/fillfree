import { useContext, type ReactNode, type Ref } from 'react';
import { PageFrameContext } from './PageHead';
import head from './page-head.module.css';
import styles from './thing-head.module.css';

/*
 * One thing's page, in its list's place, as DESIGN 7 draws it ("A thing's head"): its head on the
 * brand ground, in a band, then its body on the calm panel under it, as a list's page is drawn. The
 * page's name is its top heading, said and not drawn, and the thing's title is its second, where
 * the keyboard lands.
 */

/** The page: its name said, then the thing, its head over its body. */
export function ThingPage({
  page,
  named,
  head: thingHead,
  children,
}: {
  /** The page's name, as the rail says it. */
  page: string;
  /** The id of the thing's title, which names it. */
  named: string;
  head: ReactNode;
  children?: ReactNode;
}) {
  const frame = useContext(PageFrameContext);
  return (
    <>
      <h1 ref={frame?.heading} tabIndex={-1} className={head['said']}>
        {page}
      </h1>
      <article className={styles['page']} aria-labelledby={named}>
        {thingHead}
        <div className={head['body']}>{children}</div>
      </article>
    </>
  );
}

/**
 * The thing's head: the way back, then what a document is of, its title and facts with its one
 * number at their right, level with the title, where it has one, or its progress under them, then
 * its ways under them, the main one as the white pill.
 */
export function ThingHead({
  back,
  eyebrow,
  title,
  titleId,
  titleRef,
  facts,
  standing,
  progress,
  figure,
  ways,
  note,
  makes,
}: {
  /** The way back to its list, as the list was. */
  back: { href: string; words: string };
  /** What a document is of, over its title: "Your cover letter for". */
  eyebrow?: ReactNode;
  /** Its title, or its place held while it's read. */
  title: ReactNode;
  titleId: string;
  /** Its title, which takes the focus as it opens. */
  titleRef: Ref<HTMLHeadingElement>;
  /** Who, where and when, in the ground's muted text. */
  facts?: ReactNode;
  /** Where it stands, a line in the ground's text, any lead-in to it (`data-lead`) muted. */
  standing?: ReactNode;
  /** Where it is on its way, under its facts, as wide as the lead's measure. */
  progress?: ReactNode;
  /** Its one number, at the right. */
  figure?: ReactNode;
  /** Its ways on (`HeadWays`). */
  ways?: ReactNode;
  /** What the main way does, under the ways. */
  note?: ReactNode;
  /** What to make for it first, a line of links under them. */
  makes?: ReactNode;
}) {
  return (
    <header
      className={`${head['head'] ?? ''} ${styles['thing'] ?? ''}`}
      data-surface="brand"
      data-band
    >
      <a className={styles['back']} href={back.href}>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span data-words>{back.words}</span>
      </a>
      {eyebrow !== undefined && <p className={styles['eyebrow']}>{eyebrow}</p>}
      <div className={styles['top']}>
        <div className={styles['says']}>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles['title']}>
            {title}
          </h2>
          {facts !== undefined && <div className={styles['facts']}>{facts}</div>}
          {standing !== undefined && <p className={styles['standing']}>{standing}</p>}
          {progress !== undefined && <div className={styles['progress']}>{progress}</div>}
        </div>
        {figure !== undefined && <div className={styles['figure']}>{figure}</div>}
      </div>
      {ways !== undefined && (
        <div className={styles['ways']}>
          {ways}
          {note !== undefined && <p className={styles['note']}>{note}</p>}
          {makes !== undefined && <div className={styles['makes']}>{makes}</div>}
        </div>
      )}
    </header>
  );
}

/** The main way's place, held while the thing is read, so nothing under it moves once it is. */
export function WayHeld() {
  return <span className={styles['wayHeld']} aria-hidden="true" />;
}
