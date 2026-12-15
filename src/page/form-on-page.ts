/*
 * Whether a page holds a form a person fills in, counted once in the tab fillfree's toolbar icon
 * was pressed on, where fillfree may not read the site yet (DESIGN, "The panel beside a form on a
 * site fillfree may not use yet"). The panel asks to be allowed only beside such a page, so the
 * icon on a news site doesn't ask to be allowed there. It's run in the page by
 * `scripting.executeScript`, which sends the function alone: it takes nothing from outside
 * itself. It reads no value and leaves nothing behind.
 */

/**
 * Whether the page's own document holds a form: three or more fields a person types in or picks
 * from a list, shown and not switched off, or a file field (a resume's). Passwords and search
 * boxes don't count, nor boxes to tick and round buttons: a cookie banner's switches or a filter
 * list's are no form.
 */
export function holdsAForm(): boolean {
  const notFilled = new Set([
    'hidden',
    'password',
    'search',
    'checkbox',
    'radio',
    'submit',
    'button',
    'reset',
    'image',
  ]);
  const fields = [
    ...document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input, select, textarea',
    ),
  ].filter((field) => {
    if (field.disabled || (field instanceof HTMLInputElement && notFilled.has(field.type))) {
      return false;
    }
    // A file field is often hidden behind a button of the site's own.
    if (field instanceof HTMLInputElement && field.type === 'file') return true;
    return field.getClientRects().length > 0;
  });
  return (
    fields.length >= 3 ||
    fields.some((field) => field instanceof HTMLInputElement && field.type === 'file')
  );
}
