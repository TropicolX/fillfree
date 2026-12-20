import brand from './brand-fields.module.css';
import { at, type Stagger } from './moment';
import moment from './moment.module.css';

/**
 * The three form fields on the brand ground (DESIGN 8's moment 1, measured from the onboarding
 * reference's 1440 by 900 frame): they rise out of the drawing's foot one after another as the
 * screen appears. Still, in a working page's head, it's the two fields alone, whole, with no
 * block under them (DESIGN 7, "The working pages", the head's picture).
 */
export function BrandFields({
  still = false,
}: {
  /** Drawn in place, without rising or its block: a working page's head, opened many times a day. */
  still?: boolean;
}) {
  const rise = (stagger: Stagger) => (still ? {} : at(stagger));
  const rising = still ? undefined : moment['rise'];
  return (
    <svg
      className={brand['fields']}
      viewBox={still ? '0 0 560 226' : '0 0 560 416'}
      aria-hidden="true"
    >
      {/* Drawn from the top down, so each part rises from behind the one under it. */}
      <g className={`${brand['upper'] ?? ''} ${rising ?? ''}`} {...rise(3)}>
        <rect className={brand['top']} x="150" y="0" width="260" height="84" rx="22" />
        <path className={brand['check']} d="M362 42l7 7 14-14" />
      </g>
      <g className={`${brand['middle'] ?? ''} ${rising ?? ''}`} {...rise(2)}>
        <rect className={brand['field']} x="70" y="106" width="420" height="120" rx="28" />
        <rect className={brand['fill']} x="98" y="136" width="250" height="60" rx="14" />
        <rect className={brand['caret']} x="362" y="128" width="8" height="76" rx="4" />
      </g>
      {!still && (
        <rect
          className={`${brand['bottom'] ?? ''} ${rising ?? ''}`}
          {...rise(1)}
          x="0"
          y="246"
          width="560"
          height="170"
          rx="34"
        />
      )}
    </svg>
  );
}
