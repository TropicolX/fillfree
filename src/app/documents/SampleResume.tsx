import { paperFor } from '../../documents/pages';
import type { TemplateId } from '../../documents/template-ids';
import type { FacesByTypeface } from '../../documents/templates';
import styles from './documents-page.module.css';
import { Sheets } from './Printed';
import { Controls, useResumeSet } from './ResumeView';
import { SAMPLE_RESUME } from './sample-resume';
import { TemplatePicker } from './TemplatePicker';

/**
 * The Documents page with no profile yet (DESIGN 7, "An empty page shows what comes"): the picker,
 * each template on a made-up resume, and the one picked as it prints, marked "Sample" and said to
 * be made up. A pick is kept, so the first resume in is set in it. Nothing in it downloads.
 */
export function SampleResume({
  faces,
  template,
  swapped,
  onTemplate,
}: {
  faces: FacesByTypeface;
  template: TemplateId;
  /** Whether its pages took others' place at a press. */
  swapped: boolean;
  onTemplate: (template: TemplateId) => void;
}) {
  const { set, firsts } = useResumeSet(SAMPLE_RESUME, faces, template);
  const first = set?.pages[0];
  return (
    <div className={`${styles['page'] ?? ''} ${styles['columns'] ?? ''}`}>
      <Controls>
        <TemplatePicker
          chosen={template}
          firsts={first === undefined ? firsts : { ...firsts, [template]: first }}
          faces={faces}
          paper={first?.paper ?? paperFor(SAMPLE_RESUME)}
          onChoose={onTemplate}
        />
      </Controls>
      {set !== undefined && (
        <div className={styles['pages']} data-swapped={swapped ? '' : undefined}>
          <p className={styles['sampleLine']}>A made-up resume, till yours is in.</p>
          <Sheets
            key={template}
            pages={set.pages}
            faces={faces}
            mark={<span className={styles['sample']}>Sample</span>}
          />
        </div>
      )}
    </div>
  );
}
