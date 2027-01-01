import { useState, type CSSProperties } from 'react';
import type { Profile } from '../../profiles/profile';
import type { Unsure } from '../../resume/parse';
import { Skeleton } from '../../ui/components/Skeleton';
import { COMING, paperOf, wordsOf, type PaperBlock, type PaperLine } from './own-paper';
import styles from './own-paper.module.css';

/** What the paper's box for a resume says. */
export interface DropBox {
  says: string;
  also: string;
}

const LINE = { name: 'lineName', title: 'lineTitle', line: 'lineWords', small: 'lineWords' };

/** A line on its way, its turn after the one over it. */
function Coming({ as, turn, width }: { as: PaperLine['as']; turn: number; width: string }) {
  return (
    <span className={styles['coming']} style={{ '--turn': String(turn), width } as CSSProperties}>
      <Skeleton shape={styles[LINE[as]]} />
    </span>
  );
}

/** How wide a line on its way is drawn, for the words that take its place. */
const widthOf = (line: PaperLine): string =>
  `${String(Math.min(96, Math.max(24, wordsOf(line).length * (line.as === 'name' ? 5.4 : 2.1))))}%`;

/** A line's words, each part with what it's marked as. */
function Words({ line: { parts, between = ', ' } }: { line: PaperLine }) {
  return (
    <span className={styles['words']}>
      {parts.map(({ text, mark }, index) => (
        <span key={index}>
          {index > 0 && between}
          {mark === undefined ? text : <mark data-mark={mark}>{text}</mark>}
        </span>
      ))}
    </span>
  );
}

/** Each line's words by its key, to tell which are new. */
const saidBy = (blocks: readonly PaperBlock[]) =>
  new Map(blocks.flat().map((line) => [line.key, wordsOf(line)] as const));

/**
 * The person's own paper, which setup fills as it goes (DESIGN.md section 7, "Setup on their own
 * paper"): blank, with a box for a resume; its lines on their way while one is read; then their
 * profile, its words taking the lines' places. It stays through every step and gains what each
 * adds: a line that's new is written in, and one taken out lifts off. White in both themes, as paper
 * is. A picture of what's kept, so it's hidden from screen readers: what it shows is said in words
 * beside it.
 */
export function OwnPaper({
  profile,
  unsure = [],
  isComing = false,
  isStill = false,
  box,
  isOver = false,
  lifting,
  isTyped = false,
  className,
}: {
  /** What's kept; none while there's nothing yet. */
  profile?: Profile | undefined;
  /** What fillfree doubts in it, and what their AI added: each is marked. */
  unsure?: readonly Unsure[] | undefined;
  /** Whether a resume is being read onto it. */
  isComing?: boolean;
  /** Whether its lines on their way hold still, as something else beside it is what moves. */
  isStill?: boolean;
  /** What the box says where there's nothing on it yet. */
  box?: DropBox | undefined;
  /** Whether a file is over the page. */
  isOver?: boolean;
  /** The entry just taken out, lifting off: "experience.experience-1". */
  lifting?: string | undefined;
  /** Whether it follows what's being typed: each letter is simply there. */
  isTyped?: boolean;
  className?: string | undefined;
}) {
  const blocks = profile === undefined ? [] : paperOf(profile, unsure);
  const isBlank = !isComing && blocks.length === 0;
  // What was on it last, to tell the lines that are new; and whether its words take the place of
  // lines on their way.
  const said = saidBy(blocks);
  const now = JSON.stringify([...said]);
  const [was, setWas] = useState({ now, said, isComing });
  const [news, setNews] = useState<{ lands: boolean; lines: ReadonlySet<string> }>({
    lands: false,
    lines: new Set(),
  });
  if (was.now !== now || was.isComing !== isComing) {
    setWas({ now, said, isComing });
    setNews({
      lands: was.isComing && !isComing,
      lines: new Set(
        isTyped || was.isComing || was.said.size === 0
          ? []
          : [...said].filter(([key, words]) => was.said.get(key) !== words).map(([key]) => key),
      ),
    });
  }
  const turns = blocks.map((block, index) =>
    blocks.slice(0, index).reduce((sum, { length }) => sum + length, 0),
  );
  const comingTurns = COMING.map((_, index) =>
    COMING.slice(0, index).reduce((sum, { length }) => sum + length, 0),
  );
  return (
    <div
      className={`${styles['paper'] ?? ''} ${className ?? ''}`.trim()}
      data-theme="light"
      data-over={isOver ? '' : undefined}
      data-still={isStill ? '' : undefined}
      aria-hidden="true"
    >
      {isBlank ? (
        <>
          <p className={`${styles['name'] ?? ''} ${styles['nobody'] ?? ''}`}>Your name</p>
          {box !== undefined && (
            <div className={styles['box']}>
              <strong>{box.says}</strong>
              <span>{box.also}</span>
            </div>
          )}
        </>
      ) : isComing ? (
        COMING.map((block, at) => (
          <div key={at} className={styles['block']}>
            {block.map(({ as, width }, index) => (
              <p key={index} className={styles[as]}>
                <span className={styles['cell']}>
                  <Coming as={as} width={width} turn={(comingTurns[at] ?? 0) + index} />
                  {/* Holds the line's own height: nothing's known to say. */}
                  <span className={styles['words']}>{'\u00a0'}</span>
                </span>
              </p>
            ))}
          </div>
        ))
      ) : (
        blocks.map((block, at) => (
          <div key={at} className={styles['block']}>
            {block.map((line, index) => {
              const turn = (turns[at] ?? 0) + index;
              const isNew = news.lines.has(line.key);
              return (
                <p
                  // A line whose words changed is written afresh.
                  key={isNew ? `${line.key} ${wordsOf(line)}` : line.key}
                  className={styles[line.as]}
                  data-lands={news.lands || isNew ? '' : undefined}
                  data-lifts={
                    lifting !== undefined &&
                    (line.key === lifting || line.key.startsWith(`${lifting}.`))
                      ? ''
                      : undefined
                  }
                  style={{ '--n': String(news.lands ? turn : 0) } as CSSProperties}
                >
                  <span className={styles['cell']}>
                    {news.lands && <Coming as={line.as} width={widthOf(line)} turn={turn} />}
                    <Words line={line} />
                  </span>
                </p>
              );
            })}
          </div>
        ))
      )}
    </div>
  );
}
