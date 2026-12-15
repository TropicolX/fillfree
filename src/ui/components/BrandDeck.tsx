import brand from './brand-fields.module.css';

/**
 * The Stories head's picture (DESIGN 7, "The Stories head"): three story fields stacked as a deck,
 * each set up and right of the one before, the front one with a line and a half of words and the
 * caret after them, over the block that runs off the head's foot. Drawn in the brand fields' box
 * and colours, and in place, as a working page's head is opened many times a day.
 */
export function BrandDeck() {
  return (
    <svg className={brand['fields']} viewBox="0 0 560 416" aria-hidden="true">
      <rect className={brand['bottom']} x="0" y="246" width="560" height="170" rx="34" />
      <rect className={brand['behind']} x="190" y="14" width="300" height="140" rx="28" />
      <rect className={brand['between']} x="130" y="54" width="320" height="140" rx="28" />
      <rect className={brand['field']} x="70" y="96" width="360" height="140" rx="28" />
      <rect className={brand['fill']} x="100" y="126" width="250" height="30" rx="10" />
      <rect className={brand['fill']} x="100" y="174" width="150" height="30" rx="10" />
      <rect className={brand['caret']} x="264" y="166" width="8" height="46" rx="4" />
    </svg>
  );
}
