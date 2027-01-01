import { useState } from 'react';
import { docxOf } from '../../documents/docx';
import type { Page } from '../../documents/pages';
import { pdfOf } from '../../documents/pdf';
import type { SetResume } from '../../documents/plain';
import type { FacesByTypeface } from '../../documents/templates';
import { type ErrorEntry, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { useBriefly } from '../../ui/components/briefly';
import { showToast } from '../../ui/components/Toast';
import type { FileKind } from './resume-words';

/** Each file a document downloads as: its type, and what the toast calls it. */
const FILES = {
  pdf: { type: 'application/pdf', called: 'PDF' },
  docx: {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    called: 'Word file',
  },
} as const;

/** A document as it downloads. */
export interface Downloadable {
  /** What's set, for its Word file. */
  readonly set: SetResume;
  /** Its pages, as they print and as its PDF has them. */
  readonly pages: readonly Page[];
  readonly faces: FacesByTypeface;
  /** The title its files carry, where it has one. */
  readonly title: string | undefined;
  /** What each of its files is saved as. */
  readonly fileName: (kind: FileKind) => string;
  /** What's said where each of its files can't be made. */
  readonly failures: Readonly<Record<FileKind, ErrorEntry>>;
  readonly save: (name: string, bytes: Uint8Array, type: string) => void;
}

/**
 * A document's PDF and Word file, each made and saved when asked for, with a toast saying where
 * it went or that it couldn't be made; and which are being made, so each button stays pending
 * until its own file is.
 */
export function useDownloads({ set, pages, faces, title, fileName, failures, save }: Downloadable) {
  const [making, setMaking] = useState<ReadonlySet<FileKind>>(new Set());
  const [isPdf, saidPdf] = useBriefly(set);
  const [isDocx, saidDocx] = useBriefly(set);

  const download = async (kind: FileKind) => {
    setMaking((was) => new Set([...was, kind]));
    const { type, called } = FILES[kind];
    try {
      const titled = title === undefined ? {} : { title };
      const bytes = kind === 'pdf' ? await pdfOf(pages, titled) : await docxOf(set, faces, titled);
      const file = fileName(kind);
      save(file, bytes, type);
      (kind === 'pdf' ? saidPdf : saidDocx)();
      showToast({ text: `${called} made: ${file}. Look for it in your browser’s downloads.` });
    } catch (error) {
      logger.error(`Documents: a ${called} couldn’t be made`, error);
      showToast({ text: withCode(failures[kind]) });
    } finally {
      setMaking((was) => new Set([...was].filter((each) => each !== kind)));
    }
  };

  const made = new Set<FileKind>([
    ...(isPdf ? (['pdf'] as const) : []),
    ...(isDocx ? (['docx'] as const) : []),
  ]);
  return { making, made, download };
}
