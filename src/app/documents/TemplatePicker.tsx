import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Label, RadioButton, RadioField, RadioGroup } from 'react-aria-components';
import type { Page, Paper } from '../../documents/pages';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Button } from '../../ui/components/Button';
import { topOf, viewOf } from './page-crop';
import { PagePreview } from './PagePreview';
import styles from './template-picker.module.css';

interface TemplatePickerProps {
  /** The template chosen; none while the page loads. */
  readonly chosen: TemplateId | null;
  /** Each template's first page of the resume, once it's set; a blank sheet until then. */
  readonly firsts: Readonly<Partial<Record<TemplateId, Page>>>;
  /** Every typeface's faces, for each template's page to be drawn in; none while the page loads. */
  readonly faces?: FacesByTypeface;
  /** The paper a blank sheet stands for. */
  readonly paper: Paper;
  /** Called with the template chosen; without it, as while the page loads, none can be. */
  readonly onChoose?: (template: TemplateId) => void;
}

/**
 * The rows of cards shown before "Show all" (DESIGN 7, "Heads that step back once learned"), and
 * the cards at least, where a row holds only one.
 */
const ROWS = 2;
const CARDS = 4;

/**
 * The Documents page's "Template": a radio group of cards, each the top of the person's own first
 * page in a template and its name under it, the chosen one ringed with a check. Arrow keys move
 * between them. A card's name is its radio's name; the page on it is a picture, hidden from
 * assistive tech, as the pages under it say the same. Two rows show, four cards where a row holds
 * one, the chosen card among them, and the rest at "Show all", which stays open while the page is.
 */
export function TemplatePicker({ chosen, firsts, faces, paper, onChoose }: TemplatePickerProps) {
  const base = useId();
  const cards = useRef<HTMLDivElement>(null);
  // How many cards a row holds, measured before the first paint so the fold never shows late,
  // and again as the column's width changes. The grid's own columns are counted: a card's width
  // is a fraction of a pixel, which the row's width doesn't always divide back into whole.
  const [perRow, setPerRow] = useState<number>();
  const [all, setAll] = useState(false);
  useLayoutEffect(() => {
    const box = cards.current;
    if (box === null) return;
    const measure = () => {
      if (box.clientWidth === 0) return;
      const columns = getComputedStyle(box).gridTemplateColumns.split(' ').filter(Boolean).length;
      setPerRow(Math.max(1, columns));
    };
    measure();
    const watching = new ResizeObserver(measure);
    watching.observe(box);
    return () => {
      watching.disconnect();
    };
  }, []);
  const room =
    perRow === undefined ? TEMPLATE_IDS.length : perRow * Math.max(ROWS, Math.ceil(CARDS / perRow));
  const folds = room < TEMPLATE_IDS.length;
  const first = TEMPLATE_IDS.slice(0, room);
  // The chosen one in the last place where it's further on, so the choice always shows.
  const shown =
    !folds || all
      ? TEMPLATE_IDS
      : chosen === null || first.includes(chosen)
        ? first
        : [...first.slice(0, -1), chosen];
  return (
    <div className={styles['picker']}>
      <RadioGroup
        className={styles['group']}
        orientation="horizontal"
        value={chosen}
        isDisabled={onChoose === undefined}
        onChange={(value) => {
          const template = TEMPLATE_IDS.find((each) => each === value);
          if (template !== undefined) onChoose?.(template);
        }}
      >
        <Label className={styles['label']}>Template</Label>
        <div ref={cards} id={`${base}-cards`} className={styles['cards']}>
          {shown.map((id) => {
            const first = firsts[id];
            return (
              <RadioField key={id} value={id}>
                <RadioButton className={styles['card']}>
                  <span className={styles['sheet']}>
                    {first === undefined || faces === undefined ? (
                      <Blank paper={paper} />
                    ) : (
                      <>
                        <PagePreview page={first} faces={faces} crop={topOf(first.paper)} />
                        <span className={styles['fade']} aria-hidden="true" />
                      </>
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
      {folds && (
        // One button that stays where it is, so the keyboard's place stays with it.
        <div className={styles['more']}>
          <Button
            variant="link"
            aria-expanded={all}
            aria-controls={`${base}-cards`}
            onPress={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : `Show all ${String(TEMPLATE_IDS.length)} templates`}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The top of a sheet, as a card shows it, before its page is drawn. */
function Blank({ paper }: { readonly paper: Paper }) {
  return (
    <svg className={styles['blank']} viewBox={viewOf(paper, topOf(paper))} aria-hidden="true">
      <rect width={paper.width} height={paper.height} />
    </svg>
  );
}
