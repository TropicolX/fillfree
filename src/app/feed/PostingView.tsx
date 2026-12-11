import type { PostingPart } from '../../boards/description';
import styles from './posting.module.css';

/*
 * A job's posting as its board gave it, read into parts (`partsOf`): each heading once, where
 * its part starts, in the field-label type, and under it the part's lines, its list's items as a
 * list and the rest as paragraphs.
 */

/** A part's lines, a run of a list's items together as one list. */
function blocksOf({ lines, items = [] }: PostingPart): { list: boolean; lines: string[] }[] {
  const listed = new Set(items);
  const blocks: { list: boolean; lines: string[] }[] = [];
  lines.forEach((line, at) => {
    const list = listed.has(at);
    const last = blocks.at(-1);
    if (list && last?.list === true) last.lines.push(line);
    else blocks.push({ list, lines: [line] });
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

export function PostingView({ parts }: { parts: readonly PostingPart[] }) {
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
          {blocksOf(part).map((block, place) =>
            block.list ? (
              <ul key={place} className={styles['list']}>
                {block.lines.map((line, item) => (
                  <li key={item}>{line}</li>
                ))}
              </ul>
            ) : (
              <p key={place} className={styles['line']}>
                {block.lines[0]}
              </p>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
