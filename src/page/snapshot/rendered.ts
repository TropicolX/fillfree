/**
 * The elements under `root`, in the order a person sees them. An element with an open shadow root
 * shows that root in place of its children, and a slot shows what's assigned to it, or its own
 * children when nothing is. A light child that no slot takes isn't drawn, so it isn't listed. A
 * closed shadow root can't be read from here, and frames are read on their own.
 */
export function* rendered(root: Element | ShadowRoot): Generator<Element> {
  for (const child of root.children) yield* from(child);
}

function* from(element: Element): Generator<Element> {
  if (element instanceof HTMLSlotElement) {
    for (const assigned of element.assignedElements({ flatten: true })) yield* from(assigned);
    return;
  }
  yield element;
  yield* rendered(element.shadowRoot ?? element);
}

/** The nearest box a selector names round an element, or itself, past the shadow roots it's in. */
export function around(element: Element, selector: string): Element | null {
  const found = element.closest(selector);
  if (found !== null) return found;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? around(root.host, selector) : null;
}
