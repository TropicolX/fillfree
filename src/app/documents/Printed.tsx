import type { ReactNode } from 'react';
import type { Page } from '../../documents/pages';
import type { FacesByTypeface } from '../../documents/templates';
import { Button } from '../../ui/components/Button';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';
import { type Downloadable, useDownloads } from './use-downloads';

interface PrintedProps extends Downloadable {
  /** The line naming it: its template, paper and pages. */
  readonly summary: string;
  /**
   * Why there's nothing to download or show yet, said in the downloads' place, its pages left out
   * until there is: a letter with no words would print its greeting straight into its sign-off.
   */
  readonly held?: string | undefined;
  /** What its pages show, so another's are drawn anew in their place rather than changed. */
  readonly showing?: string;
  /** Whether they took another's place at a press: they fade in where the others were. */
  readonly swapped?: boolean;
}

/**
 * A document as it prints: a line naming it with "Download PDF" and "Download Word" beside it,
 * and its pages; or why they're not offered and shown yet.
 */
export function Printed({ summary, held, showing, swapped = false, ...file }: PrintedProps) {
  const { making, download } = useDownloads(file);

  return (
    <div className={styles['resume']} data-swapped={swapped ? '' : undefined}>
      <div className={styles['bar']}>
        <p className={styles['summary']}>{summary}</p>
        {held !== undefined ? (
          <p className={styles['held']}>{held}</p>
        ) : (
          <div className={styles['downloads']}>
            <Button
              variant="primary"
              isPending={making.has('pdf')}
              onPress={() => void download('pdf')}
            >
              Download PDF
            </Button>
            <Button
              variant="secondary"
              isPending={making.has('docx')}
              onPress={() => void download('docx')}
            >
              Download Word
            </Button>
          </div>
        )}
      </div>
      {held === undefined && <Sheets key={showing} pages={file.pages} faces={file.faces} />}
    </div>
  );
}

/** A document's pages, as they print; on a sample's first, `mark` over its corner. */
export function Sheets({
  pages,
  faces,
  mark,
}: {
  pages: readonly Page[];
  faces: FacesByTypeface;
  mark?: ReactNode;
}) {
  return (
    <div className={styles['sheets']}>
      {pages.map((page, at) => (
        <div key={at} className={styles['sheet']}>
          {at === 0 && mark}
          <PagePreview
            page={page}
            faces={faces}
            label={`Page ${String(at + 1)} of ${String(pages.length)}`}
          />
        </div>
      ))}
    </div>
  );
}
