import { memo } from 'react';
import { drawnText, stretchesOf, type Face } from '../../documents/fonts';
import type { PlacedText } from '../../documents/flow';
import type { Colour } from '../../documents/lines';
import type { Page } from '../../documents/pages';
import type { FacesByTypeface } from '../../documents/templates';
import type { Typeface } from '../../documents/typefaces';
import { viewOf, type Crop } from './page-crop';
import './document-fonts.css';
import styles from './preview.module.css';

/** Each typeface's family, as `document-fonts.css` declares it. */
const FAMILY: Readonly<Record<Typeface, string | undefined>> = {
  inter: styles['inter'],
  'source-serif': styles['sourceSerif'],
};

/** How a face is drawn: its typeface's family, and its weight. */
interface Drawn {
  readonly family: string | undefined;
  readonly weight: 400 | 700;
}

/** Each of `faces`, as it's drawn. */
const drawnFaces = (faces: FacesByTypeface): ReadonlyMap<Face, Drawn> =>
  new Map(
    Object.values(faces).flatMap(({ typeface, regular, bold }): [Face, Drawn][] => [
      [regular, { family: FAMILY[typeface], weight: 400 }],
      [bold, { family: FAMILY[typeface], weight: 700 }],
    ]),
  );

interface PagePreviewProps {
  readonly page: Page;
  /**
   * Every typeface's faces, for each run to be drawn in its own face's typeface and weight, as a
   * template may set a page in more than one.
   */
  readonly faces: FacesByTypeface;
  /**
   * What a screen reader calls the page, as "Page 1 of 2". Without one the page is a picture of
   * itself, as a template's thumbnail is, and hidden from assistive tech.
   */
  readonly label?: string;
  /** The part of the page drawn, as a template's card draws its top; else all of it. */
  readonly crop?: Crop;
}

/**
 * A page of a document as it prints, drawn as SVG in points: each run of text where the PDF sets
 * it, in the same files of the same typeface (`document-fonts.css`) and with the same stand-ins
 * for characters they lack, and each rule as a bar. Its text stays text, for a screen reader to
 * read in the order it's set. It's drawn again only when its page or faces change, not each time
 * a template's thumbnail comes in beside it.
 */
export const PagePreview = memo(function PagePreview({
  page,
  faces,
  label,
  crop,
}: PagePreviewProps) {
  const { paper, placed } = page;
  const drawn = drawnFaces(faces);
  return (
    <svg
      className={styles['page']}
      viewBox={viewOf(paper, crop)}
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'group', 'aria-label': label })}
    >
      <rect className={styles['paper']} width={paper.width} height={paper.height} />
      {placed.map((item, at) =>
        item.kind === 'text' ? (
          <RunPreview key={at} item={item} drawn={drawn.get(item.run.face)} />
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
function RunPreview({ item, drawn }: { readonly item: PlacedText; readonly drawn?: Drawn }) {
  const { face, size } = item.run;
  const stretches = stretchesOf(face, item.text, size);
  const marks = stretches.flatMap((stretch, at) => ('mark' in stretch ? [{ at, ...stretch }] : []));
  const text = (
    <text
      className={[styles['ink'], drawn?.family].filter((name) => name !== undefined).join(' ')}
      style={inkOf(item.run.colour)}
      x={item.x}
      y={item.baseline}
      fontSize={size}
      fontWeight={drawn?.weight ?? 400}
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
