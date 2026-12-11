import { Label, RadioButton, RadioField, RadioGroup } from 'react-aria-components';
import type { Page, Paper } from '../../documents/pages';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { facesFor, TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { PagePreview } from './PagePreview';
import styles from './template-picker.module.css';

interface TemplatePickerProps {
  /** The template chosen; none while the page loads. */
  readonly chosen: TemplateId | null;
  /** Each template's first page of the resume, once it's set; a blank sheet until then. */
  readonly firsts: Readonly<Partial<Record<TemplateId, Page>>>;
  /** Every typeface's faces, each template's page drawn in its own; none while the page loads. */
  readonly faces?: FacesByTypeface;
  /** The paper a blank sheet stands for. */
  readonly paper: Paper;
  /** Called with the template chosen; without it, as while the page loads, none can be. */
  readonly onChoose?: (template: TemplateId) => void;
}

/**
 * The Documents page's "Template": a radio group of cards, each the person's own first page in a
 * template and its name under it, the chosen one ringed with a check. Arrow keys move between
 * them. A card's name is its radio's name; the page on it is a picture, hidden from assistive
 * tech, as the pages under it say the same.
 */
export function TemplatePicker({ chosen, firsts, faces, paper, onChoose }: TemplatePickerProps) {
  return (
    <RadioGroup
      className={styles['picker']}
      orientation="horizontal"
      value={chosen}
      isDisabled={onChoose === undefined}
      onChange={(value) => {
        const template = TEMPLATE_IDS.find((id) => id === value);
        if (template !== undefined) onChoose?.(template);
      }}
    >
      <Label className={styles['label']}>Template</Label>
      <div className={styles['cards']}>
        {TEMPLATE_IDS.map((id) => {
          const first = firsts[id];
          return (
            <RadioField key={id} value={id}>
              <RadioButton className={styles['card']}>
                <span className={styles['sheet']}>
                  {first === undefined || faces === undefined ? (
                    <Blank paper={paper} />
                  ) : (
                    <PagePreview page={first} faces={facesFor(faces, id)} />
                  )}
                  <span className={styles['badge']} aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                </span>
                <span className={styles['name']}>{TEMPLATES[id].name}</span>
              </RadioButton>
            </RadioField>
          );
        })}
      </div>
    </RadioGroup>
  );
}

/** A sheet at the paper's proportions, before its page is drawn. */
function Blank({ paper }: { readonly paper: Paper }) {
  return (
    <svg
      className={styles['blank']}
      viewBox={`0 0 ${String(paper.width)} ${String(paper.height)}`}
      aria-hidden="true"
    >
      <rect width={paper.width} height={paper.height} />
    </svg>
  );
}
