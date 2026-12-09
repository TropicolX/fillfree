// @ts-check
/**
 * Colours, type and spacing come only from src/ui/tokens.css (DESIGN.md section 5, SPEC 5). Every
 * other stylesheet may only use tokens, so these rules turn a raw value into an error.
 */

const NO_UNITS = []; // only var(--token), keywords and unitless numbers

/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'color-no-hex': [true, { message: 'Colours come from tokens.css (DESIGN.md section 5).' }],
    'color-named': ['never', { message: 'Colours come from tokens.css (DESIGN.md section 5).' }],
    'function-disallowed-list': [
      ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
      { message: 'Colours come from tokens.css (DESIGN.md section 5).' },
    ],
    'declaration-property-unit-allowed-list': [
      {
        '/^(font|font-size|line-height|letter-spacing)$/': NO_UNITS,
        '/^(margin|padding|gap|row-gap|column-gap)/': ['%'],
        // The shorthand and every longhand, physical and logical (border-start-end-radius).
        '/^border(-[a-z]+)*-radius$/': ['%'],
      },
      { message: 'Type, spacing and radii come from tokens.css (DESIGN.md section 5).' },
    ],
    // CSS Modules are read as styles.camelCase from TypeScript.
    'selector-class-pattern': [
      '^[a-z][a-zA-Z0-9]*$',
      { message: 'Use camelCase class names, read as styles.name in TypeScript.' },
    ],
    'custom-property-pattern': '^[a-z0-9]+(-[a-z0-9]+)*$',
    // Six-digit hex, so tokens.css reads exactly like the design reference's token table.
    'color-hex-length': 'long',
    // Font family names keep their own case ("Inter", "Bricolage Grotesque").
    'value-keyword-case': ['lower', { ignoreProperties: ['font-family', '/^--font-/'] }],
    // Tokens are grouped by role, with a blank line between groups.
    'custom-property-empty-line-before': null,
    // A focus ring is never removed (DESIGN.md section 6). A container that never shows focus
    // itself may opt out, with a disable comment that says why.
    'declaration-property-value-disallowed-list': [
      { outline: ['none', '0'], 'outline-style': ['none'], 'outline-width': ['0'] },
      { message: 'Focus rings are never removed (DESIGN.md section 6).' },
    ],
  },
  reportDescriptionlessDisables: true,
  overrides: [
    {
      // The one place raw values live.
      files: ['src/ui/tokens.css'],
      rules: {
        'color-no-hex': null,
        'function-disallowed-list': null,
        'declaration-property-unit-allowed-list': null,
      },
    },
  ],
};
