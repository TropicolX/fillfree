import { asksToChoose } from '../../engine/fit';
import { isControl } from './controls';
import { seen } from './shown';
import { seenText } from './text';

/*
 * What a custom list shows as chosen. Many draw the choice as text beside a text field that
 * stays empty (every list on a Greenhouse page does), so the field's
 * own value says nothing, and the choice is read the way a person reads it: the words drawn in
 * the list's box, on the field's own line.
 */

/** What isn't part of a list's own drawing: a label, another field, or something to press. */
const OTHERS =
  'label, input, select, textarea, button, [role="button"], [contenteditable=""], [contenteditable="true"]';

/**
 * Words that ask the person to type or look something up, as a list's placeholder does when it
 * isn't "Select...": "Search…", "Start typing", "Type to search", "Enter a country". Anything
 * ending in an ellipsis counts, as placeholders are written and choices aren't. Kept narrow on
 * purpose, so a choice such as "Search engine" is still a choice: reading a real choice as none
 * only means the list is filled again, while reading a placeholder as a choice would leave the
 * list empty and never say so.
 */
const asksToType = (words: string) =>
  /(…|\.{3})\s*$/.test(words) ||
  /^(start typing|begin typing|type (to|here|a|an|your|the)\b|search( (for|here)\b|$)|enter (a|an|your|the)\b)/i.test(
    words,
  );

/** Whether an element is marked as a placeholder by its own name, as list libraries mark theirs. */
const namedPlaceholder = (element: Element) =>
  /placeholder/i.test(`${element.id} ${element.getAttribute('class') ?? ''}`);

/** Words for a screen reader, or for nobody: never the choice a person sees. */
const NOT_THE_CHOICE =
  '[aria-hidden="true"], [aria-live], [role="log"], [role="status"], [role="alert"]';

/**
 * A chosen choice drawn as a chip, with a control of its own to take it out: react-select's
 * `multi-value`, as Greenhouse draws a list that takes several answers.
 */
const CHIP = '[class*="multi-value"]';

/**
 * The box drawn for a list's field: as far up from it as there's still nothing else in it but the
 * list's own parts. An open list's options don't end it, nor a chosen chip's control to take it
 * out.
 */
function boxOf(field: Element): Element {
  const { body } = field.ownerDocument;
  let box = field;
  for (let up = field.parentElement; up !== null && up !== body; up = up.parentElement) {
    if (up instanceof HTMLLabelElement || up instanceof HTMLFormElement) break;
    const another = [...up.querySelectorAll(OTHERS)].some(
      (each) =>
        each !== field &&
        !field.contains(each) &&
        each.closest('[role="listbox"]') === null &&
        each.closest(CHIP) === null,
    );
    if (another) break;
    box = up;
  }
  return box;
}

/** Whether a box is on a field's own line: they overlap by more than half the shorter one's height. */
function onTheLine(box: DOMRect, line: DOMRect): boolean {
  const shared = Math.min(box.bottom, line.bottom) - Math.max(box.top, line.top);
  return shared > Math.min(box.height, line.height) / 2;
}

/**
 * The choice a list shows beside its field, or nothing: the words a person sees in the list's box
 * on the field's line, less its placeholder (what the field names as describing it, or an
 * element named a placeholder), what's there for screen readers alone, and the options of a list
 * that's open. Words that only ask for a choice or for typing ("Select...", "Search…") are no
 * choice. A hint under the field isn't on its line, so isn't read.
 */
export function shownChoice(field: Element): string {
  const box = boxOf(field);
  if (box === field) return '';
  // The IDs the field names as describing it; none when it names none (an element with no ID
  // must not count as named).
  const describing = new Set(
    (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean),
  );
  const line = field.getBoundingClientRect();
  const walker = field.ownerDocument.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let words = '';
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent?.closest(NOT_THE_CHOICE) !== null) continue;
    // A chip's control to take it out says what it does, not what's chosen.
    if (parent.closest(`${CHIP} button, ${CHIP} [role="button"]`) !== null) continue;
    let apart = false;
    for (let at: Element | null = parent; at !== null && at !== box; at = at.parentElement) {
      if (isControl(at) || describing.has(at.id) || namedPlaceholder(at)) apart = true;
    }
    if (apart || !seen(parent) || !onTheLine(parent.getBoundingClientRect(), line)) continue;
    words += ` ${node.textContent ?? ''}`;
  }
  const choice = words.replace(/\s+/g, ' ').trim();
  return asksToChoose(choice) || asksToType(choice) ? '' : choice;
}

/**
 * The choice a list asked as a button shows: its own words, unless they only ask for a choice
 * ("Select One"), which is none.
 */
export function buttonChoice(button: Element): string {
  const words = seenText(button).replace(/\s+/g, ' ').trim();
  return asksToChoose(words) ? '' : words;
}
