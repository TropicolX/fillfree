import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * What a job site's own scripts could use to tell that fillfree is installed (SPEC 2.6). Everything
 * here runs in the page's main world, the way a site's detection script would.
 */

/** Every file in a build, as paths relative to its root. */
export function buildFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? buildFiles(path, root) : [relative(root, path)];
  });
}

/**
 * A page script that asks for each URL and reports which ones answered. `no-cors` mode resolves with
 * an opaque response whenever the browser lets the page load the file, and rejects when it doesn't.
 */
export function probeScript(urls: readonly string[]): string {
  return `Promise.all(${JSON.stringify(urls)}.map((url) =>
    fetch(url, { mode: 'no-cors' }).then(() => url, () => null),
  )).then((answered) => answered.filter((url) => url !== null))`;
}

/**
 * Looks through the page for anything that names fillfree or points at an extension: elements,
 * attributes, text, open shadow roots, stylesheets, loaded resources, fonts, globals, and the page's
 * own storage (a content script shares it). Returns one line per trace found. Self-contained, because
 * it is serialized into the page.
 */
export async function findTraces(): Promise<string[]> {
  const found: string[] = [];
  // Any extension scheme: chrome-extension:// (Chrome, Edge), moz-extension:// (Firefox) and the rest.
  const telltale = /[a-z-]*extension:\/\/|fillfree/i;
  const check = (where: string, text: string | null | undefined) => {
    if (text && telltale.test(text)) found.push(`${where}: ${text.slice(0, 120)}`);
  };
  const scanTree = (root: Document | ShadowRoot, label: string) => {
    for (const element of root.querySelectorAll('*')) {
      check(`${label} element`, element.localName);
      for (const attribute of element.attributes) {
        check(`${label} attribute name`, attribute.name);
        check(`${label} ${attribute.name}`, attribute.value);
      }
      if (element.shadowRoot) scanTree(element.shadowRoot, `${label} open shadow root`);
    }
    for (const sheet of root.adoptedStyleSheets) {
      for (const rule of sheet.cssRules) check(`${label} adopted style`, rule.cssText);
    }
  };
  scanTree(document, 'page');
  check('page text', document.documentElement.textContent);
  for (const sheet of document.styleSheets) {
    check('stylesheet', sheet.href);
    try {
      for (const rule of sheet.cssRules) check('style rule', rule.cssText);
    } catch {
      // A cross-origin stylesheet can't be read by the page either.
    }
  }
  for (const entry of performance.getEntriesByType('resource'))
    check('loaded resource', entry.name);
  document.fonts.forEach((face) => {
    check('font face', face.family);
  });
  for (const key of Object.getOwnPropertyNames(window)) check('global', key);
  for (const store of [localStorage, sessionStorage]) {
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index) ?? '';
      check('page storage key', key);
      check(`page storage ${key}`, store.getItem(key));
    }
  }
  check('cookie', document.cookie);
  for (const database of await indexedDB.databases()) check('IndexedDB database', database.name);
  for (const name of await caches.keys()) check('cache', name);
  return found;
}
