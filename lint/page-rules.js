// @ts-check
/**
 * ESLint selectors that keep fillfree invisible to job sites (SPEC 2.6). PAGE_SELECTORS apply to code
 * that runs inside a job site (PAGE_FILES); SRC_SELECTORS to all product code.
 */

/**
 * Content scripts, and the code they share, live here and only here. Scripts the background injects
 * with scripting.executeScript run in pages too, so they live in src/page.
 */
export const PAGE_FILES = [
  // WXT takes both `content` and `<name>.content`, as a file or as a folder.
  'src/entrypoints/{content,*.content}.{ts,tsx}',
  'src/entrypoints/{content,*.content}/**/*.{ts,tsx}',
  'src/page/**/*.{ts,tsx}',
];

/**
 * An asset path, plain or with any query but ?raw and ?inline (which give its text), or any module
 * asked for as a ?url: both become an extension URL.
 */
const ASSET_URL = String.raw`/\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|css)(?:$|\?(?!(?:raw|inline)$))|\?(?:.*&)?url(?:&|$)/`;
/** fillfree's own database and secrets modules. */
const FILLFREE_DATA = String.raw`/(?:^|\/)(?:storage|secrets)\//`;

/**
 * Every way code loads a module, matched on its path: import, import(), and export ... from. With
 * `valuesOnly`, type-only imports and exports pass, because they vanish from the build.
 */
function fromModule(pattern, { valuesOnly = false } = {}) {
  const imports = valuesOnly ? "[importKind!='type']" : '';
  const exports = valuesOnly ? "[exportKind!='type']" : '';
  return [
    `ImportDeclaration${imports}[source.value=${pattern}]`,
    `ImportExpression[source.value=${pattern}]`,
    `ExportNamedDeclaration${exports}[source.value=${pattern}]`,
    `ExportAllDeclaration${exports}[source.value=${pattern}]`,
  ].join(', ');
}

export const PAGE_SELECTORS = [
  {
    selector: "CallExpression[callee.name='postMessage']",
    message: 'Code in job sites never posts messages to the page (SPEC 2.6).',
  },
  {
    selector:
      "CallExpression[callee.property.name='postMessage']:not([callee.object.name=/^port$|Port$/]):not([callee.object.property.name=/^port$|Port$/])",
    message:
      'Code in job sites never posts messages to the page (SPEC 2.6). A runtime port is fine: call it port.',
  },
  {
    selector:
      "CallExpression[callee.property.name='attachShadow']:not(:has(Property[key.name='mode'][value.value='closed']))",
    message:
      "UI on job sites lives in a shadow root with { mode: 'closed' } written out (SPEC 2.6).",
  },
  {
    selector: "MemberExpression[property.name='getURL']",
    message: 'Never put an extension URL into a job site (SPEC 2.6). Inline the SVG or the style.',
  },
  {
    selector: "CallExpression[callee.computed=true][callee.property.value='postMessage']",
    message: 'Code in job sites never posts messages to the page (SPEC 2.6).',
  },
  {
    selector: "CallExpression[callee.computed=true][callee.property.value='attachShadow']",
    message: "Call attachShadow by name, with { mode: 'closed' } written out (SPEC 2.6).",
  },
  {
    selector:
      "ObjectPattern > Property[key.name='getURL'], MemberExpression[object.type='MetaProperty'][property.name='url']",
    message: 'Never put an extension URL into a job site (SPEC 2.6). Inline the SVG or the style.',
  },
  {
    selector: fromModule(ASSET_URL),
    message:
      "In a job site an asset's URL is an extension URL the page can see (SPEC 2.6). Import its text with ?raw, or a stylesheet with ?inline.",
  },
  {
    selector:
      "Identifier[name=/^(?:localStorage|sessionStorage|indexedDB|caches)$/], MemberExpression[property.name='cookie']",
    message:
      "Content scripts share the page's storage and cookies, so the page can read them (SPEC 2.6). Keep data in the background and ask for it through messaging.",
  },
  {
    selector: fromModule(FILLFREE_DATA, { valuesOnly: true }),
    message:
      "fillfree's database and secrets would open in the job site's origin, where the page can list them (SPEC 2.6). Ask the background through messaging.",
  },
  {
    selector: "Literal[value='wxt:locationchange']",
    message:
      "WXT sends its location-change event on the page's window, named with fillfree's ID, where a job site can listen for it (SPEC 2.6). Watch the address with the Navigation API or the background's tabs events.",
  },
  {
    selector:
      "NewExpression[callee.name='FontFace'], MemberExpression[object.property.name='fonts'][property.name='add']",
    message:
      'A job site can list the fonts added to its document. Use the system font (DESIGN.md section 7).',
  },
];

export const SRC_SELECTORS = [
  {
    selector: "Property[key.name='world'][value.value='MAIN']",
    message: "Never run code in a page's own world, where the page can see it (SPEC 2.6).",
  },
];
