import brand from './brand-fields.module.css';
import { at, type Stagger } from './moment';
import moment from './moment.module.css';

/**
 * The three form fields on the brand ground (DESIGN 8's moment 1, measured from the onboarding
 * reference's 1440 by 900 frame): they rise out of the drawing's foot one after another as the
 * screen appears. With `celebrating` (you're set, SPEC 4.1's biggest moment), the middle one also
 * fills like the logo, its caret moving across, and the top one's check pops; it fills to its end,
 * the welcome's field finished, and its caret, there, goes.
 */
export function BrandFields({
  celebrating = false,
  still = false,
}: {
  celebrating?: boolean;
  /** Drawn in place, without rising: a working page's head, opened many times a day. */
  still?: boolean;
}) {
  // Celebrating, the headline leads and the fields follow it, rather than rising in the corner
  // before any words show.
  const after = celebrating ? 2 : 0;
  const rise = (stagger: 1 | 2 | 3) => (still ? {} : at((stagger + after) as Stagger));
  const rising = still ? undefined : moment['rise'];
  return (
    <svg className={brand['fields']} viewBox="0 0 560 416" aria-hidden="true">
      {/* Drawn from the top down, so each part rises from behind the one under it. */}
      <g className={`${brand['upper'] ?? ''} ${rising ?? ''}`} {...rise(3)}>
        <rect className={brand['top']} x="150" y="0" width="260" height="84" rx="22" />
        <path
          className={`${brand['check'] ?? ''} ${celebrating ? (moment['pop'] ?? '') : ''}`}
          {...(celebrating ? at(10) : {})}
          d="M362 42l7 7 14-14"
        />
      </g>
      <g className={`${brand['middle'] ?? ''} ${rising ?? ''}`} {...rise(2)}>
        <rect className={brand['field']} x="70" y="106" width="420" height="120" rx="28" />
        <rect
          className={`${brand['fill'] ?? ''} ${celebrating ? (moment['grow'] ?? '') : ''}`}
          {...(celebrating ? at(6) : {})}
          x="98"
          y="136"
          width={celebrating ? 364 : 250}
          height="60"
          rx="14"
        />
        <g className={celebrating ? brand['done'] : undefined} {...(celebrating ? at(6) : {})}>
          <rect
            className={
              celebrating
                ? `${brand['caret'] ?? ''} ${brand['caretToEnd'] ?? ''} ${moment['caret'] ?? ''}`
                : brand['caret']
            }
            {...(celebrating ? at(6) : {})}
            x={celebrating ? 476 : 362}
            y="128"
            width="8"
            height="76"
            rx="4"
          />
        </g>
      </g>
      <rect
        className={`${brand['bottom'] ?? ''} ${rising ?? ''}`}
        {...rise(1)}
        x="0"
        y="246"
        width="560"
        height="170"
        rx="34"
      />
    </svg>
  );
}
