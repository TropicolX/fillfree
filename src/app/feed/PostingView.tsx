import type { PostingPart } from '../../boards/description';
import { SIGNED, STARTUP_JOBS } from '../../boards/startup-jobs';
import type { Mark } from '../../jobs/fit/marks';
import { MarkedText } from './MarkedText';
import styles from './posting.module.css';

/*
 * A job's posting as its board gave it, read into parts (`partsOf`): each heading once, where
 * its part starts, in the field-label type, and under it the part's lines, its list's items as a
 * list and the rest as paragraphs, with what its fit names marked in them.
 */

/** A line, and its place in its part. */
interface Line {
  text: string;
  at: number;
}

/** A part's lines, a run of a list's items together as one list. */
function blocksOf({ lines, items = [] }: PostingPart): { list: boolean; lines: Line[] }[] {
  const listed = new Set(items);
  const blocks: { list: boolean; lines: Line[] }[] = [];
  lines.forEach((text, at) => {
    const list = listed.has(at);
    const last = blocks.at(-1);
    if (list && last?.list === true) last.lines.push({ text, at });
    else blocks.push({ list, lines: [{ text, at }] });
  });
  return blocks;
}

/** The headings that start at this part: from the first that differs from the part before's. */
function headingsFrom(part: PostingPart, before: PostingPart | undefined) {
  const was = before?.headings ?? [];
  const from = part.headings.findIndex((heading, depth) => heading !== was[depth]);
  return from === -1
    ? []
    : part.headings.slice(from).map((text, at) => ({ text, depth: from + at }));
}

/** The line a posting from Startup Jobs ends with, its name a link there, as its terms ask. */
const SignedByStartupJobs = () => (
  <>
    {SIGNED.slice(0, -'startup.jobs'.length)}
    <a href={STARTUP_JOBS} target="_blank" rel="noreferrer">
      startup.jobs
    </a>
  </>
);

export function PostingView({
  parts,
  marks = [],
}: {
  parts: readonly PostingPart[];
  /** What its fit names, where it says it (`marksIn`). */
  marks?: readonly Mark[];
}) {
  // What they have is drawn one after another, down the posting.
  const has = marks.filter((mark) => mark.has);
  const marked = ({ text, at }: Line, part: number) =>
    text === SIGNED ? (
      <SignedByStartupJobs key={at} />
    ) : (
      <MarkedText
        key={at}
        text={text}
        marks={marks
          .filter((mark) => mark.part === part && mark.at === at)
          .map((mark) => (mark.has ? { ...mark, drawn: has.indexOf(mark) + 1 } : mark))}
      />
    );
  return (
    <div className={styles['posting']}>
      {parts.map((part, at) => (
        // Keyed by place: a posting's parts and lines are read once and never move.
        <div key={at} className={styles['part']}>
          {headingsFrom(part, parts[at - 1]).map(({ text, depth }) =>
            depth === 0 ? (
              <h3 key={depth} className={styles['heading']}>
                {text}
              </h3>
            ) : (
              <h4 key={depth} className={styles['heading']}>
                {text}
              </h4>
            ),
          )}
          {blocksOf(part).map(({ list, lines }, place) =>
            list ? (
              <ul key={place} className={styles['list']}>
                {lines.map((line) => (
                  <li key={line.at}>{marked(line, at)}</li>
                ))}
              </ul>
            ) : (
              <p key={place} className={styles['line']}>
                {lines.map((line) => marked(line, at))}
              </p>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
