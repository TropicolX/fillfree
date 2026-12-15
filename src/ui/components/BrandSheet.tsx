import brand from './brand-fields.module.css';

/** The sections under the name, their widths, each a line down the sheet. */
const SECTIONS = [192, 160, 176, 120];
const FIRST = 66;
const STEP = 28;

/**
 * The Documents head's picture (DESIGN 7, "The Documents head"): one white sheet standing up, in a
 * page's proportions, the name on it as a line on the highlighter, the sections as short lines in
 * the ground's tint and the caret after the last, in front of the block that runs off the head's
 * foot. Drawn in the brand fields' box and colours, and still, as the other heads' are.
 */
export function BrandSheet() {
  const last = FIRST + STEP * (SECTIONS.length - 1);
  return (
    <svg className={brand['fields']} viewBox="0 0 560 416" aria-hidden="true">
      <rect className={brand['bottom']} x="0" y="246" width="560" height="170" rx="34" />
      <rect className={brand['field']} x="164" y="-14" width="256" height="300" rx="24" />
      <rect className={brand['top']} x="188" y="14" width="144" height="32" rx="12" />
      {SECTIONS.map((width, at) => (
        <rect
          key={width}
          className={brand['ruled']}
          x="196"
          y={FIRST + STEP * at}
          width={width}
          height="12"
          rx="6"
        />
      ))}
      <rect
        className={brand['caret']}
        x={196 + (SECTIONS.at(-1) ?? 0) + 12}
        y={last - 6}
        width="5"
        height="24"
        rx="2.5"
      />
    </svg>
  );
}
