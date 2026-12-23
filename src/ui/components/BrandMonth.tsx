import brand from './brand-fields.module.css';

/** The month's days in rows of seven: the first eleven gone by, then the rest to the month's end. */
const ROWS = [7, 7, 4];
const GONE = 11;
/** The interview's day: the fifth of the second row. */
const MARKED = 11;

/**
 * The Interviews head's picture (DESIGN 7, "The Interviews head"): a month of small day fields on
 * the ground's light tint, those gone by paler, and one day on the highlighter, whole, with nothing
 * under it. No caret in it: the caret is fillfree filling a field, and fillfree fills no day, it
 * reads the calendar; alone in a day it read as a slip. Drawn in the brand fields' scale and
 * colours, and still, as a working page's head is opened many times a day.
 */
export function BrandMonth() {
  const days = ROWS.flatMap((count, row) =>
    Array.from({ length: count }, (_, column) => ({ row, column })),
  );
  return (
    <svg className={brand['fields']} viewBox="0 24 560 206" aria-hidden="true">
      <rect className={brand['column']} x="14" y="24" width="532" height="206" rx="30" />
      {days.map(({ row, column }, day) => {
        const x = 38 + column * 72;
        const y = 57 + row * 52;
        return day === MARKED ? (
          <rect
            key={day}
            className={brand['top']}
            x={x - 8}
            y={y - 8}
            width="68"
            height="52"
            rx="16"
          />
        ) : (
          <rect
            key={day}
            className={day < GONE ? brand['gone'] : brand['field']}
            x={x}
            y={y}
            width="52"
            height="36"
            rx="12"
          />
        );
      })}
    </svg>
  );
}
