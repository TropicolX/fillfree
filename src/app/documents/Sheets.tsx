import type { ReactNode } from 'react';
import type { Page } from '../../documents/pages';
import type { FacesByTypeface } from '../../documents/templates';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';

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
