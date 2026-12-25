import { JSDOM } from 'jsdom';
import { partsHere, type Markup, type PostingPart } from '../../src/boards/description';

/*
 * A posting's markup read by the extension's own code, so that what a job asks is the same here as
 * in the extension. That code takes a page's parser, which Node has none of, so jsdom's stands in.
 * Some of the rarer ways of hiding words get past it that wouldn't get past a browser's. That's
 * fine here and nowhere else: nothing read here goes to a model, and the extension reads a posting
 * for itself once its job is opened.
 */

/** What reading a posting takes of a page, none of which Node has. */
const NAMES = [
  'DOMParser',
  'NodeFilter',
  'Element',
  'HTMLElement',
  'Text',
  'CSSStyleSheet',
  'CSSStyleRule',
  'CSSGroupingRule',
];

/** A window keeps every page it has read, about 0.4 MB each, so a long run takes a new one. */
const READ_BY_ONE = 100;

let read = 0;
let page = newPage();

function newPage(): Record<string, unknown> {
  const { window } = new JSDOM();
  return Object.fromEntries(NAMES.map((name) => [name, window[name] as unknown]));
}

/**
 * A posting's markup in parts. A page's parser is here only while it reads: other code asks
 * whether there is one, to know what it runs in.
 */
export function readPosting(pieces: readonly Markup[]): PostingPart[] {
  if (read === READ_BY_ONE) {
    page = newPage();
    read = 0;
  }
  read += 1;
  Object.assign(globalThis, page);
  try {
    return partsHere(pieces);
  } finally {
    for (const name of NAMES) Reflect.deleteProperty(globalThis, name);
  }
}
