import { memo } from 'react';
import { drawnText, stretchesOf } from '../../documents/fonts';
import type { PlacedText } from '../../documents/flow';
import type { Colour } from '../../documents/lines';
import type { Page } from '../../documents/pages';
import type { Faces } from '../../documents/plain';
import type { Typeface } from '../../documents/typefaces';
import './document-fonts.css';
import styles from './preview.module.css';

/** Each typeface's family, as `document-fonts.css` declares it. */
const FAMILY: Readonly<Record<Typeface, string | undefined>> = {
  inter: styles['inter'],
  'source-serif': styles['sourceSerif'],
};

interface PagePreviewProps {
  readonly page: Page;
  /** The faces the page is set in, for its typeface and to tell bold from regular. */
  readonly faces: Faces;
  /**
   * What a screen reader calls the page, as "Page 1 of 2". Without one the page is a picture of
   * itself, as a template's thumbnail is, and hidden from assistive tech.
   */
  readonly label?: string;
}

/**
 * A page of a document as it prints, drawn as SVG in points: each run of text where the PDF sets
 * it, in the same files of the same typeface (`document-fonts.css`) and with the same stand-ins
 * for characters they lack, and each rule as a bar. Its text stays text, for a screen reader to
 * read in the order it's set. It's drawn again only when its page or faces change, not each time
 * a template's thumbnail comes in beside it.
 */
export const PagePreview = memo(function PagePreview({ page, faces, label }: PagePreviewProps) {
  const { paper, placed } = page;
  return (
    <svg
      className={[styles['page'], FAMILY[faces.typeface]].join(' ')}
      viewBox={`0 0 ${String(paper.width)} ${String(paper.height)}`}
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'group', 'aria-label': label })}
    >
      <rect className={styles['paper']} width={paper.width} height={paper.height} />
      {placed.map((item, at) =>
        item.kind === 'text' ? (
          <RunPreview key={at} item={item} bold={item.run.face === faces.bold} />
        ) : (
          <rect
            key={at}
            className={styles['ink']}
            style={inkOf(item.colour)}
            x={item.x}
            y={item.y}
            width={item.width}
            height={item.thickness}
          />
        ),
      )}
    </svg>
  );
});

/** Ink of a colour other than black, over the stylesheet's. */
const inkOf = (colour: Colour | undefined) => (colour === undefined ? undefined : { fill: colour });

/**
 * A run of text. A character the typeface has nothing for is drawn as the mark the PDF prints in
 * its place, from the same file, as the browser would otherwise draw it in another font, and the
 * text after it starts where the PDF sets it. The character stays in the text, unpainted, for a
 * screen reader to read and a copy to keep, and the mark is hidden from assistive tech.
 */
function RunPreview({ item, bold }: { readonly item: PlacedText; readonly bold: boolean }) {
  const { face, size } = item.run;
  const stretches = stretchesOf(face, item.text, size);
  const marks = stretches.flatMap((stretch, at) => ('mark' in stretch ? [{ at, ...stretch }] : []));
  const text = (
    <text
      className={styles['ink']}
      style={inkOf(item.run.colour)}
      x={item.x}
      y={item.baseline}
      fontSize={size}
      fontWeight={bold ? 700 : 400}
      xmlSpace="preserve"
    >
      {marks.length === 0
        ? drawnText(face, item.text)
        : stretches.map((stretch, at) => (
            <tspan
              key={at}
              x={item.x + stretch.x}
              className={'mark' in stretch ? styles['unpainted'] : undefined}
            >
              {stretch.text}
            </tspan>
          ))}
    </text>
  );
  if (marks.length === 0) return text;
  return (
    <g>
      {text}
      {marks.map(({ at, x, mark, unitsPerEm }) => {
        const scale = size / unitsPerEm;
        const place = `translate(${String(item.x + x)} ${String(item.baseline)})`;
        return (
          <path
            key={at}
            aria-hidden="true"
            className={styles['ink']}
            style={inkOf(item.run.colour)}
            transform={`${place} scale(${String(scale)} ${String(-scale)})`}
            d={mark}
          />
        );
      })}
    </g>
  );
}
