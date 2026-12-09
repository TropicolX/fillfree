// @ts-check
/**
 * ESLint selectors for colours, type and spacing hard-coded in TypeScript. They belong in
 * src/ui/tokens.css (DESIGN.md section 5, SPEC 5); inline styles may use var(--token).
 */

/**
 * Inline style properties that take a colour, type or spacing value, as patterns so every longhand
 * counts: borderTopLeftRadius, marginInlineStart, borderBottomColor and the rest.
 */
const STYLE_PROPERTIES = [
  'color',
  'background(?:Color)?',
  'border\\w*Color',
  'outlineColor',
  'fill',
  'stroke',
  'font(?:Size|Family|Weight)?',
  'lineHeight',
  'letterSpacing',
  '(?:margin|padding)\\w*',
  '(?:row|column)?Gap',
  'gap',
  'border\\w*Radius',
  'boxShadow',
];

const message =
  'Colours, type and spacing come from src/ui/tokens.css (DESIGN.md section 5). Use a CSS class or var(--token).';

/** A hex colour, as the whole value or inside one ('1px solid #0e0f1a'). An anchor such as '#how' isn't hex. */
const HEX = String.raw`(?:^|[\s(,])#(?:[0-9a-fA-F]{3,4}){1,2}(?:$|[\s),;])`;
/** A colour function anywhere in a value, such as a shadow's rgb(). */
const COLOUR_FUNCTION = String.raw`(?:^|[^\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(`;

/** A style property that takes a colour, type or spacing value, in a JSX style attribute. */
const STYLE_VALUE = `JSXAttribute[name.name='style'] Property[key.name=/^(?:${STYLE_PROPERTIES.join('|')})$/]`;
/** Where a value can sit: the whole value, either branch of a condition, or after && or ||. */
const STYLE_VALUE_PLACES = [
  '> {type}.value',
  'ConditionalExpression > {type}.consequent',
  'ConditionalExpression > {type}.alternate',
  'LogicalExpression > {type}.right',
];
/** A raw value is a string, number or template that doesn't start with var(--token). */
const RAW_VALUES = [
  ['Literal', ':not([value=/^var\\(/])'],
  ['TemplateLiteral', ':not([quasis.0.value.raw=/^var\\(/])'],
];

export const TOKEN_SELECTORS = [
  // In plain strings and in template literals alike.
  { selector: `Literal[value=/${HEX}/]`, message },
  { selector: `TemplateElement[value.raw=/${HEX}/]`, message },
  { selector: `Literal[value=/${COLOUR_FUNCTION}/]`, message },
  { selector: `TemplateElement[value.raw=/${COLOUR_FUNCTION}/]`, message },
  // Raw values in inline styles, wherever a value can sit.
  ...STYLE_VALUE_PLACES.flatMap((place) =>
    RAW_VALUES.map(([type, notToken]) => ({
      selector: `${STYLE_VALUE} ${place.replace('{type}', type)}${notToken}`,
      message,
    })),
  ),
];
