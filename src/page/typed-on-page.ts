/*
 * Whether a page holds anything a person typed or picked, asked before fillfree loads it again, as
 * that clears it (DESIGN.md section 7, "The panel beside a page it can't read"). It's run in the
 * page by `scripting.executeScript`, which sends the function alone: it takes nothing from outside
 * itself. It says only yes or no, and leaves nothing behind.
 */

/**
 * Whether a field shown on the page's own document holds words, a tick, a choice or a file. What
 * the page came with counts too: many sites keep a field's first value the same as what's in it,
 * so the two can't be told apart, and asking once too often loses nothing.
 */
export function holdsTyped(): boolean {
  const notTyped = new Set([
    'hidden',
    'search',
    'submit',
    'button',
    'reset',
    'image',
    'range',
    'color',
  ]);
  const shown = (element: Element) => element.getClientRects().length > 0;
  for (const field of document.querySelectorAll('input, select, textarea')) {
    if (field instanceof HTMLInputElement) {
      // A file field is often hidden behind a button of the site's own.
      if (field.type === 'file') {
        if ((field.files?.length ?? 0) > 0) return true;
      } else if (field.type === 'checkbox' || field.type === 'radio') {
        if (field.checked && shown(field)) return true;
      } else if (!notTyped.has(field.type) && field.value.trim() !== '' && shown(field)) {
        return true;
      }
    } else if (field instanceof HTMLTextAreaElement) {
      if (field.value.trim() !== '' && shown(field)) return true;
    } else if (field instanceof HTMLSelectElement) {
      const picked = field.selectedOptions[0];
      if (field.selectedIndex > 0 && picked?.defaultSelected === false && shown(field)) return true;
    }
  }
  return [...document.querySelectorAll('[contenteditable=""], [contenteditable="true"]')].some(
    (box) => shown(box) && box.textContent.trim() !== '',
  );
}
