import brand from './brand-fields.module.css';

/** The skills' chips under the name, their widths; the third is the one on the highlighter. */
const CHIPS = [94, 123, 81, 106];
const MARKED = 2;
const GAP = 21;

/**
 * The Profiles head's picture (DESIGN 7, "The Profiles head"): a card of the person on the
 * ground's light tint, a round face and two lines beside it, the second paler, then a row of small
 * fields as the skills' chips, one on the highlighter with the caret, over the block that runs off
 * the head's foot. Drawn in the brand fields' box and colours, and still, as the other heads' are.
 */
export function BrandPerson() {
  const chips = CHIPS.map((width, at) => ({
    width,
    x: 52 + CHIPS.slice(0, at).reduce((sum, each) => sum + each + GAP, 0),
  }));
  return (
    <svg className={brand['fields']} viewBox="0 0 560 416" aria-hidden="true">
      <rect className={brand['bottom']} x="0" y="246" width="560" height="170" rx="34" />
      <rect className={brand['column']} x="14" y="24" width="532" height="206" rx="30" />
      <circle className={brand['field']} cx="90" cy="92" r="38" />
      <rect className={brand['field']} x="154" y="60" width="255" height="26" rx="13" />
      <rect className={brand['gone']} x="154" y="101" width="179" height="21" rx="10.5" />
      {chips.map(({ width, x }, at) =>
        at === MARKED ? (
          <g key={x}>
            <rect
              className={brand['top']}
              x={x - 6}
              y="154"
              width={width + 12}
              height="50"
              rx="16"
            />
            <rect
              className={brand['caret']}
              x={x + width - 16}
              y="165"
              width="5"
              height="28"
              rx="2.5"
            />
          </g>
        ) : (
          <rect
            key={x}
            className={brand['field']}
            x={x}
            y="160"
            width={width}
            height="38"
            rx="13"
          />
        ),
      )}
    </svg>
  );
}
