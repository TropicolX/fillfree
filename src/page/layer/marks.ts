import tokens from '../../ui/tokens.css?raw';
import { actionsOf, wayOn } from '../fill/actions';
import { snapshotOf, type Field } from '../snapshot/fields';
import type { ElementIds } from '../snapshot/ids';
import rings from './marks.css?raw';
import { isLinkedIn, openLayer, type Layer } from './layer';

/*
 * The fields a run left for the person, marked on the page in fillfree's own layer (SPEC 4.7:
 * "Fields it can't fill confidently are highlighted for the user"). A ring around
 * each, cobalt inside and the highlighter outside, so it shows on a light page and a dark one
 * alike, and nothing else: the side panel says what each one asks. The rings follow their
 * fields as the page scrolls or changes size, and take no clicks.
 */

/**
 * The design system's tokens, set on the layer's root instead of the page's (`:root` there is the
 * page's), then the rings' own styles: written out, never a link to the extension (SPEC 2.6).
 */
const STYLES = `${tokens.replaceAll(':root', ':host')}\n${rings}`;

/**
 * Space between a field and its ring, in pixels, across and up and down: close round a field, so
 * it stays clear of the label above, and more at the sides of choices with their words, so it
 * doesn't run through the letters, but not above them, where the question often sits close (as
 * on Lever's stand-in).
 */
const GAP = { field: { x: 1, y: 1 }, words: { x: 6, y: 2 } };

/**
 * How far out a box may reach and still hold a field snugly, in pixels: more at the sides, where
 * a list draws its arrow beside its typing box, than above and below, where a label would be.
 */
const SNUG = { side: 48, edge: 12 };

/** The least a box can be to ring, in pixels: anything smaller is drawn by another. */
const LEAST = { width: 24, height: 16 };

/**
 * The box a person sees for a field: its own, or where it's drawn too small to see, the nearest
 * one around it big enough to ring. A file input under its "Attach" button is a pixel square,
 * and a list's typing box can be a sliver inside the box that shows its choice (seen on the
 * stand-ins, 2026-12-01).
 */
function seenBox(element: Element): Element {
  let seen = element;
  for (let at: Element | null = element; at !== null; at = at.parentElement) {
    if (at === at.ownerDocument.body) return element;
    const box = at.getBoundingClientRect();
    if (box.width >= LEAST.width && box.height >= LEAST.height) {
      seen = at;
      break;
    }
  }
  // Then out to a box that holds it snugly, as a list's bordered box holds its typing box: the
  // reach counted from that first box, so wrappers in wrappers can't add up to a card.
  const inner = seen.getBoundingClientRect();
  for (let at = seen.parentElement; at !== null && at !== at.ownerDocument.body;) {
    const outer = at.getBoundingClientRect();
    const snug =
      inner.left - outer.left <= SNUG.side &&
      outer.right - inner.right <= SNUG.side &&
      inner.top - outer.top <= SNUG.edge &&
      outer.bottom - inner.bottom <= SNUG.edge;
    if (!snug) break;
    seen = at;
    at = at.parentElement;
  }
  return seen;
}

/**
 * A box or a radio with its own words: a choice is the box and what it says ("Right away"), as a
 * consent is the box and its sentence. Any other field is ringed alone, not its label.
 */
const withWords = (element: Element): Element[] =>
  element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio')
    ? [element, ...(element.labels ?? [])]
    : [element];

/** What the auto-apply agent is acting on now, and how (DESIGN 7). */
export interface Acting {
  id: string;
  doing: 'filling' | 'pressing';
}

/** The words on its tag, so its ring isn't taken for a focus ring. */
const DOING: Record<Acting['doing'], string> = {
  filling: 'Filling this',
  pressing: 'Pressing this',
};

/** Space between what the agent acts on and its ring: outside a person's ring, should both be. */
const ACTING_GAP = { x: 4, y: 4 };

/** The words on the way on's tag, once fillfree has asked all it can: it's theirs to press. */
const YOUR_TURN = 'Your turn';

/** How light a background may be and still be a dark page's: the light of a mid grey. */
const DARK = 0.18;

/** How light a colour is, as WCAG measures it, from its red, green and blue (0 to 255). */
function lightOf(red: number, green: number, blue: number): number {
  const [r, g, b] = [red, green, blue].map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** A colour as red, green and blue (0 to 255) with its alpha (0 to 1). */
type Colour = [number, number, number, number];

/** One pixel to draw a colour on, off the page: nothing of it is in the page's document. */
let pixel: OffscreenCanvasRenderingContext2D | null | undefined;

/**
 * A CSS colour as red, green, blue and alpha, whatever space the page writes it in (`oklch()`,
 * `color(srgb …)`, `rgb()`): drawn on the pixel and read back, so the browser does the sums.
 */
function colourOf(css: string): Colour | undefined {
  // A browser with no pixel to draw on reads every page as light, the ring's colour on white.
  if (typeof OffscreenCanvas === 'undefined') return undefined;
  pixel ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (pixel === null) return undefined;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return [red, green, blue, alpha / 255];
}

/**
 * Whether the ring round an element is drawn on a dark page: what shows around it, from the box
 * it sits in out, is darker than a mid grey. A background partly see-through is laid over what's
 * behind it, down to the first solid one or the browser's white, as the page draws them. The
 * element's own fill doesn't count, as the ring is drawn outside it (a field's white box on a
 * dark page is still a dark page's).
 */
function onDark(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  const layers: Colour[] = [];
  for (let at: Element | null = element; at !== null && view !== null; at = at.parentElement) {
    const colour = colourOf(view.getComputedStyle(at).backgroundColor);
    if (colour === undefined || colour[3] === 0) continue;
    layers.push(colour);
    if (colour[3] === 1) break;
  }
  const shown = layers.reduceRight<[number, number, number]>(
    (behind, [red, green, blue, alpha]) => [
      alpha * red + (1 - alpha) * behind[0],
      alpha * green + (1 - alpha) * behind[1],
      alpha * blue + (1 - alpha) * behind[2],
    ],
    [255, 255, 255],
  );
  return lightOf(...shown) < DARK;
}

/** The box around several: a group's members, ringed as one question. */
function around(elements: readonly Element[]): DOMRect | undefined {
  const boxes = elements
    .filter((element) => element.isConnected)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 || box.height > 0);
  if (boxes.length === 0) return undefined;
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/** The fields marked on a page, while any are. */
export interface Marks {
  /**
   * Marks these fields, by the IDs a read gave them, what the agent is acting on, and the form's
   * way on, in place of any marked before. The way on is brought into view as it's first marked.
   */
  show: (ids: readonly string[], acting?: Acting, onward?: boolean) => number;
  /** Takes every mark off, and the layer with them. */
  clear: () => void;
  /**
   * Scrolls the page so a field, by the ID a read gave it, sits in the middle of the window, and
   * flashes its ring where it's marked (DESIGN 6, "Show me"): whether it's on the page to show.
   */
  bring: (id: string) => boolean;
  /** Where each ring is drawn, or nothing for one hidden: what a test can't see in a closed root. */
  boxes: () => (DOMRect | undefined)[];
  /** Whether each ring is flashing, as `boxes` lists them. */
  flashing: () => boolean[];
  /** The agent's ring, where it's drawn, its tag's words, and whether it's a dark page's. */
  acting: () => { box: DOMRect; words: string; dark: boolean } | undefined;
  /** The way on's ring, where it's drawn, and its tag's words. */
  onward: () => { box: DOMRect; words: string } | undefined;
}

/** Marks for a page, drawn in fillfree's layer while there are fields to mark. */
export function marksOn(page: Document, ids: ElementIds, hostname?: string): Marks {
  let layer: Layer | undefined;
  // Each field marked: its ID (none for the agent's), the boxes a person sees for it (a group's,
  // each of its members'), and its ring.
  let marked: {
    id?: string;
    seen: Element[];
    gap: { x: number; y: number };
    ring: HTMLElement;
  }[] = [];
  let frame: number | undefined;
  // The agent's ring, among those marked, while there is one.
  let agent: { ring: HTMLElement; words: string; dark: boolean } | undefined;
  // The way on's ring while there is one, and the button last brought into view, so it's brought
  // once: the rings are asked again as the person works, and the page isn't taken back each time.
  let way: HTMLElement | undefined;
  let brought: Element | undefined;

  const place = () => {
    frame = undefined;
    for (const { seen, gap, ring } of marked) {
      const box = around(seen);
      ring.hidden = box === undefined;
      if (box === undefined) continue;
      ring.style.left = `${String(box.left - gap.x)}px`;
      ring.style.top = `${String(box.top - gap.y)}px`;
      ring.style.width = `${String(box.width + 2 * gap.x)}px`;
      ring.style.height = `${String(box.height + 2 * gap.y)}px`;
    }
  };
  const soon = () => {
    frame ??= page.defaultView?.requestAnimationFrame(place);
  };
  const view = page.defaultView;

  // The page moves most while the person fills the very fields ringed: a box for words grows as
  // they type, a message opens above, a row is added. Any change of size or content places the
  // rings again, at most once a frame, as a scroll does.
  const sized = view === null ? undefined : new view.ResizeObserver(soon);
  const changed = view === null ? undefined : new view.MutationObserver(soon);
  const clear = () => {
    view?.removeEventListener('scroll', soon, true);
    view?.removeEventListener('resize', soon);
    sized?.disconnect();
    changed?.disconnect();
    if (frame !== undefined) view?.cancelAnimationFrame(frame);
    frame = undefined;
    marked = [];
    agent = undefined;
    way = undefined;
    brought = undefined;
    layer?.close();
    layer = undefined;
  };

  // A group is ringed as one question, around all its members: the choices a read gave it.
  const membersOf = (fields: readonly Field[], id: string): Element[] => {
    const field = fields.find((each) => each.id === id);
    const grouped = field?.kind === 'choice' || field?.kind === 'checkboxes';
    const members = grouped ? field.options.map((option) => option.id) : [id];
    return members
      .map((member) => (member === undefined ? undefined : ids.elementOf(member)))
      .filter((element): element is Element => element !== undefined)
      .flatMap(withWords);
  };

  /** Scrolls an element to the middle of the window: at once with reduced motion. */
  const toMiddle = (element: Element) => {
    const still = view?.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
    seenBox(element).scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: still ? 'instant' : 'smooth',
    });
  };

  /** Flashes a ring, off then on again at the next frame, so a second ask flashes it again. */
  const flash = (ring: HTMLElement) => {
    ring.classList.remove('flash');
    view?.requestAnimationFrame(() => {
      ring.classList.add('flash');
    });
    ring.addEventListener(
      'animationend',
      () => {
        ring.classList.remove('flash');
      },
      { once: true },
    );
  };

  return {
    show: (wanted, acting, onward) => {
      const fields = snapshotOf(page, ids);
      const elements = wanted
        .map((id) => ({ id, members: membersOf(fields, id) }))
        .filter(({ members }) => members.length > 0);
      const doing = acting === undefined ? undefined : ids.elementOf(acting.id);
      const on = onward === true ? wayOn(actionsOf(page, ids)) : undefined;
      const send = on === undefined ? undefined : ids.elementOf(on.id);
      if (elements.length === 0 && doing === undefined && send === undefined) {
        clear();
        return 0;
      }
      layer ??= openLayer(page, STYLES, hostname);
      if (layer === undefined) return 0;
      const { root } = layer;
      for (const { ring } of marked) ring.remove();
      agent = undefined;
      way = undefined;
      marked = elements.map(({ id, members }) => {
        const ring = page.createElement('div');
        ring.className = 'mark';
        root.append(ring);
        const worded = members.some((member) => member instanceof HTMLLabelElement);
        return { id, seen: members.map(seenBox), gap: worded ? GAP.words : GAP.field, ring };
      });
      if (acting !== undefined && doing !== undefined) {
        const box = seenBox(doing);
        const dark = onDark(box.parentElement ?? box);
        const ring = page.createElement('div');
        ring.className = dark ? 'acting onDark' : 'acting';
        const tag = page.createElement('span');
        tag.className = 'tag';
        tag.textContent = DOING[acting.doing];
        ring.append(tag);
        root.append(ring);
        marked.push({ seen: [box], gap: ACTING_GAP, ring });
        agent = { ring, words: DOING[acting.doing], dark };
      }
      if (send !== undefined) {
        const ring = page.createElement('div');
        ring.className = 'mark way';
        const tag = page.createElement('span');
        tag.className = 'tag';
        tag.textContent = YOUR_TURN;
        ring.append(tag);
        root.append(ring);
        marked.push({ seen: [seenBox(send)], gap: ACTING_GAP, ring });
        way = ring;
        if (brought !== send) {
          brought = send;
          toMiddle(send);
          flash(ring);
        }
      } else brought = undefined;
      place();
      view?.addEventListener('scroll', soon, true);
      view?.addEventListener('resize', soon);
      sized?.disconnect();
      sized?.observe(page.documentElement);
      for (const { seen } of marked) for (const box of seen) sized?.observe(box);
      changed?.observe(page.body, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      return marked.length;
    },
    clear,
    bring: (id) => {
      if (isLinkedIn(hostname ?? page.location.hostname)) return false;
      const [first] = membersOf(snapshotOf(page, ids), id);
      if (first?.isConnected !== true) return false;
      // With reduced motion the page jumps there, and the ring fades once (marks.css).
      toMiddle(first);
      const ring = marked.find((each) => each.id === id)?.ring;
      if (ring !== undefined) flash(ring);
      return true;
    },
    boxes: () => marked.map(({ ring }) => (ring.hidden ? undefined : ring.getBoundingClientRect())),
    flashing: () => marked.map(({ ring }) => ring.classList.contains('flash')),
    acting: () =>
      agent === undefined || agent.ring.hidden
        ? undefined
        : { box: agent.ring.getBoundingClientRect(), words: agent.words, dark: agent.dark },
    onward: () =>
      way === undefined || way.hidden
        ? undefined
        : { box: way.getBoundingClientRect(), words: YOUR_TURN },
  };
}
