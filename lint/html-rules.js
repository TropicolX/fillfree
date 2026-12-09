// @ts-check
/**
 * Unsafe HTML, checked in our source (SPEC 2.5). Firefox's add-on linter flags every assignment to
 * innerHTML in the built bundle, including React DOM's own, which only runs for
 * dangerouslySetInnerHTML. So our code may never use dangerouslySetInnerHTML, ESLint runs the same
 * no-unsanitized rules on src, and the bundle lint skips that one rule (package.json, lint:firefox).
 */
export const HTML_SELECTORS = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'Never render raw HTML (SPEC 2.5). Build elements, or use text.',
  },
];
