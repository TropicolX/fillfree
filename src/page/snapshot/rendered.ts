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

/** The box an element is in, as `rendered` lists them: the slot it's shown in, or its shadow's host. */
function above(element: Element): Element | null {
  const root = element.getRootNode();
  const host = root instanceof ShadowRoot ? root.host : null;
  return element.assignedSlot ?? element.parentElement ?? host;
}

/** Every box round an element, the nearest first. */
export function* boxesRound(element: Element): Generator<Element> {
  for (let box = above(element); box !== null; box = above(box)) yield box;
}

/** The nearest box a selector names round an element, or itself. */
export function around(element: Element, selector: string): Element | null {
  if (element.matches(selector)) return element;
  for (const box of boxesRound(element)) if (box.matches(selector)) return box;
  return null;
}
