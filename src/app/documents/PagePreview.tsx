import { drawnText } from '../../documents/fonts';
import type { Page } from '../../documents/pages';
import type { Faces } from '../../documents/plain';
import './document-fonts.css';
import styles from './preview.module.css';

interface PagePreviewProps {
  readonly page: Page;
  /** The faces the page is set in, to tell bold from regular. */
  readonly faces: Faces;
  /** What a screen reader calls the page, as "Page 1 of 2". */
  readonly label: string;
}

/**
 * A page of a document as it prints, drawn as SVG in points: each run of text where the PDF sets
 * it, in the same files of the same typeface (`document-fonts.css`) and with the same stand-ins
 * for characters they lack, and each rule as a bar. Its text stays text, for a screen reader to
 * read in the order it's set.
 */
export function PagePreview({ page, faces, label }: PagePreviewProps) {
  const { paper, placed } = page;
  return (
    <svg
      className={styles['page']}
      viewBox={`0 0 ${String(paper.width)} ${String(paper.height)}`}
      role="group"
      aria-label={label}
    >
      <rect className={styles['paper']} width={paper.width} height={paper.height} />
      {placed.map((item, at) =>
        item.kind === 'text' ? (
          <text
            key={at}
            className={styles['ink']}
            x={item.x}
            y={item.baseline}
            fontSize={item.run.size}
            fontWeight={item.run.face === faces.bold ? 700 : 400}
            xmlSpace="preserve"
          >
            {drawnText(item.run.face, item.text)}
          </text>
        ) : (
          <rect
            key={at}
            className={styles['ink']}
            x={item.x}
            y={item.y}
            width={item.width}
            height={item.thickness}
          />
        ),
      )}
    </svg>
  );
}
