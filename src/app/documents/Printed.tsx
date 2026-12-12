import { useState } from 'react';
import { docxOf } from '../../documents/docx';
import type { Page } from '../../documents/pages';
import { pdfOf } from '../../documents/pdf';
import type { SetResume } from '../../documents/plain';
import type { FacesByTypeface } from '../../documents/templates';
import { type ErrorEntry, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { showToast } from '../../ui/components/Toast';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';
import type { FileKind } from './resume-words';

/** Each file a document downloads as: its type, and what the toast calls it. */
const FILES = {
  pdf: { type: 'application/pdf', called: 'PDF' },
  docx: {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    called: 'Word file',
  },
} as const;

interface PrintedProps {
  /** What's set, for its Word file. */
  readonly set: SetResume;
  /** Its pages, as they print and as its PDF has them. */
  readonly pages: readonly Page[];
  readonly faces: FacesByTypeface;
  /** The line naming it: its template, paper and pages. */
  readonly summary: string;
  /** The title its files carry, where it has one. */
  readonly title: string | undefined;
  /** What each of its files is saved as. */
  readonly fileName: (kind: FileKind) => string;
  /** What's said where each of its files can't be made. */
  readonly failures: Readonly<Record<FileKind, ErrorEntry>>;
  readonly save: (name: string, bytes: Uint8Array, type: string) => void;
}

/**
 * A document as it prints: a line naming it with "Download PDF" and "Download Word" beside it,
 * and its pages.
 */
export function Printed({
  set,
  pages,
  faces,
  summary,
  title,
  fileName,
  failures,
  save,
}: PrintedProps) {
  // Each file being made, so either button stays pending until its own file is.
  const [making, setMaking] = useState<ReadonlySet<FileKind>>(new Set());

  const download = async (kind: FileKind) => {
    setMaking((was) => new Set([...was, kind]));
    const { type, called } = FILES[kind];
    try {
      const titled = title === undefined ? {} : { title };
      const bytes = kind === 'pdf' ? await pdfOf(pages, titled) : await docxOf(set, faces, titled);
      const file = fileName(kind);
      save(file, bytes, type);
      showToast({ text: `${called} made: ${file}. Look for it in your browser’s downloads.` });
    } catch (error) {
      logger.error(`Documents: a ${called} couldn’t be made`, error);
      showToast({ text: withCode(failures[kind]) });
    } finally {
      setMaking((was) => new Set([...was].filter((each) => each !== kind)));
    }
  };

  return (
    <div className={styles['resume']}>
      <div className={styles['bar']}>
        <p className={styles['summary']}>{summary}</p>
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
      </div>
      <div className={styles['sheets']}>
        {pages.map((page, at) => (
          <div key={at} className={styles['sheet']}>
            <PagePreview
              page={page}
              faces={faces}
              label={`Page ${String(at + 1)} of ${String(pages.length)}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
