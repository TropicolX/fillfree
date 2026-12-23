import type { ComponentProps, KeyboardEvent, RefObject } from 'react';
import { TextArea } from 'react-aria-components';
import { grow, useGrow } from '../grow';

/** A text area's breaks as spaces, one for one, so the caret stays where it was. */
function onOneLine(box: HTMLTextAreaElement) {
  if (!box.value.includes('\n')) return;
  const at = box.selectionStart;
  box.value = box.value.replaceAll('\n', ' ');
  box.setSelectionRange(at, at);
}

/**
 * Sends a form as Enter in an input does: by its first submit button, so one that's disabled holds
 * it back. A form with no such button is sent as it is.
 */
function sendForm(form: HTMLFormElement) {
  const main = [...form.elements].find(
    (each): each is HTMLButtonElement =>
      each instanceof HTMLButtonElement && each.type === 'submit',
  );
  if (main) main.click();
  else form.requestSubmit();
}

/** Enter does what it does in a one-line input: it sends the box's form, and adds no break. */
function onEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  // Enter that picks a word from an input method's list is the list's.
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  const handled = event.defaultPrevented;
  event.preventDefault();
  const { form } = event.currentTarget;
  if (!handled && form) sendForm(form);
}

/**
 * A box for a line of the person's own words: one line tall while they fit, then as tall as they
 * are, so a long one never runs out of sight as it does in an input. It stays one line of text:
 * Enter adds no break, and breaks in what's pasted come in as spaces.
 */
export function LineBox({
  box,
  words,
  ...props
}: Omit<ComponentProps<typeof TextArea>, 'ref' | 'rows' | 'onInput' | 'onKeyDown'> & {
  box: RefObject<HTMLTextAreaElement | null>;
  /** The words in it, which it's fitted to as they change from outside. */
  words: string;
}) {
  useGrow(box, words);
  return (
    <TextArea
      {...props}
      ref={box}
      rows={1}
      onInput={(event) => {
        onOneLine(event.currentTarget);
        grow(event.currentTarget);
      }}
      onKeyDown={onEnter}
    />
  );
}
