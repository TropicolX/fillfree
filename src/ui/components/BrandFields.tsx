import type { ReactNode } from 'react';
import brand from './brand-fields.module.css';
import { at, type Stagger } from './moment';
import moment from './moment.module.css';

/**
 * The three form fields on the brand ground (DESIGN 8's moment 1, measured from the onboarding
 * reference's 1440 by 900 frame): they rise out of the drawing's foot one after another as the
 * screen appears, then the middle one fills like the logo, its caret moving across with the fill,
 * and the top one's check pops. Still, in a working page's head, it's the two fields alone,
 * whole, with no block under them and nothing moving (DESIGN 7, "The working pages", the head's
 * picture). Given `children`, the block under the fields is a card holding them, as tall as they
 * need, the fields rising from behind it as from behind the block (DESIGN 7, "So far", on the
 * welcome).
 */
export function BrandFields({
  still = false,
  children,
}: {
  /** Drawn in place, without rising or its block: a working page's head, opened many times a day. */
  still?: boolean;
  /** What the block under the fields holds, on the welcome: "Your setup". */
  children?: ReactNode;
}) {
  const rise = (stagger: Stagger) => (still ? {} : at(stagger));
  const rising = still ? undefined : moment['rise'];
  // Once the middle field is all but up, it fills, and as the fill ends the check pops.
  const moving = (name: string, stagger: Stagger) =>
    still ? { name: undefined, at: {} } : { name: moment[name], at: at(stagger) };
  const filling = moving('grow', 7);
  const travelling = moving('caret', 7);
  const popping = moving('pop', 14);
  const fields = (
    <svg
      className={brand['fields']}
      viewBox={still ? '0 0 560 226' : '0 0 560 416'}
      aria-hidden="true"
    >
      {/* Drawn from the top down, so each part rises from behind the one under it. */}
      <g className={`${brand['upper'] ?? ''} ${rising ?? ''}`} {...rise(3)}>
        <rect className={brand['top']} x="150" y="0" width="260" height="84" rx="22" />
        <path
          {...popping.at}
          className={[brand['check'], popping.name].filter(Boolean).join(' ')}
          d="M362 42l7 7 14-14"
        />
      </g>
      <g className={`${brand['middle'] ?? ''} ${rising ?? ''}`} {...rise(2)}>
        <rect className={brand['field']} x="70" y="106" width="420" height="120" rx="28" />
        <rect
          {...filling.at}
          className={[brand['fill'], filling.name].filter(Boolean).join(' ')}
          x="98"
          y="136"
          width="250"
          height="60"
          rx="14"
        />
        <rect
          {...travelling.at}
          className={[brand['caret'], travelling.name].filter(Boolean).join(' ')}
          x="362"
          y="128"
          width="8"
          height="76"
          rx="4"
        />
      </g>
      {!still && children === undefined && (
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
  if (still || children === undefined) return fields;
  // The card in the block's place, over the drawing's foot, so the fields rise out from behind it.
  return (
    <div className={brand['drawing']}>
      {fields}
      <div className={`${brand['slab'] ?? ''} ${rising ?? ''}`} {...rise(1)}>
        {children}
      </div>
    </div>
  );
}
