import { isControl } from './controls';
import { colouredAway, seen } from './shown';

/** Whether an element sits in the flow of its block's text, so its words run on from the text before. */
const inline = (element: Element) => getComputedStyle(element).display.startsWith('inline');

/** The block a text node's words belong to: its nearest element that isn't laid out inline. */
function blockOf(node: Node): Element | null {
  let at = node.parentElement;
  while (at !== null && inline(at)) at = at.parentElement;
  return at;
}

/**
 * The text a person reads in an element, in order: each run of words in its own markup whose
 * element they can see (shown.ts), a space between blocks, and each run of spaces made one. (The
 * shadow content of a custom element inside it isn't read: labels and questions don't use it.)
 * Text the page doesn't show, or colours as what's behind it, is left out (SPEC 2.4: hidden text
 * never reaches a model), and so is everything inside a control: a list's options, a field's own
 * text. With `apart`, so is everything inside that element.
 */
export function seenText(element: Element, apart?: Element): string {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const seenHere = new Map<Element, boolean>();
  let text = '';
  let block: Element | null = null;
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || inControl(parent, element)) continue;
    if (apart?.contains(parent) === true) continue;
    let shows = seenHere.get(parent);
    if (shows === undefined) {
      shows = seen(parent) && !colouredAway(parent);
      seenHere.set(parent, shows);
    }
    if (!shows) continue;
    const here = blockOf(node);
    text += (block !== null && here !== block ? ' ' : '') + (node.textContent ?? '');
    block = here;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** Whether an element is a control, or inside one, below `top`. */
function inControl(element: Element, top: Element): boolean {
  for (let at: Element | null = element; at !== null && at !== top; at = at.parentElement) {
    if (isControl(at) || at instanceof HTMLOptionElement) return true;
  }
  return false;
}
