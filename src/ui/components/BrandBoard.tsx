import brand from './brand-fields.module.css';

/**
 * The Applications head's picture (DESIGN 7, "The Applications head"): three columns of a board in
 * the ground's light tint, the first two holding white fields and the last one field on the
 * highlighter with the check, over the block that runs off the head's foot. Drawn in the brand
 * fields' box and colours, and still, as a working page's head is opened many times a day.
 */
export function BrandBoard() {
  return (
    <svg className={brand['fields']} viewBox="0 0 560 416" aria-hidden="true">
      <rect className={brand['bottom']} x="0" y="246" width="560" height="170" rx="34" />
      <rect className={brand['column']} x="14" y="24" width="156" height="206" rx="26" />
      <rect className={brand['column']} x="202" y="24" width="156" height="206" rx="26" />
      <rect className={brand['column']} x="390" y="24" width="156" height="206" rx="26" />
      <rect className={brand['field']} x="32" y="44" width="120" height="44" rx="14" />
      <rect className={brand['field']} x="32" y="104" width="120" height="44" rx="14" />
      <rect className={brand['field']} x="220" y="44" width="120" height="44" rx="14" />
      <rect className={brand['field']} x="220" y="104" width="80" height="44" rx="14" />
      <rect className={brand['top']} x="408" y="44" width="120" height="60" rx="16" />
      <path className={brand['check']} d="M458 74l7 7 14-14" />
    </svg>
  );
}
