/**
 * The page reader's element IDs, kept off the page (SPEC 2.6): nothing is written to the DOM. Each
 * element gets a short ID ("e1", "e2", …) the first time it's read and keeps it while it's on the
 * page. The IDs live in a WeakMap, and the way back holds a weak reference only, so an element the
 * page removes can still be collected. The form engine and the agent name elements by these IDs.
 */
export class ElementIds {
  #next = 1;
  readonly #ids = new WeakMap<Element, string>();
  readonly #elements = new Map<string, WeakRef<Element>>();

  /** The element's ID, given now if it has none yet. */
  idOf(element: Element): string {
    let id = this.#ids.get(element);
    if (id === undefined) {
      id = `e${String(this.#next++)}`;
      this.#ids.set(element, id);
      this.#elements.set(id, new WeakRef(element));
    }
    return id;
  }

  /** The element with this ID, while it's on the page. */
  elementOf(id: string): Element | undefined {
    const element = this.#elements.get(id)?.deref();
    if (element === undefined) this.#elements.delete(id);
    return element?.isConnected === true ? element : undefined;
  }
}
