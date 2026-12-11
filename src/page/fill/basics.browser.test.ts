import { afterEach, describe, expect, it, vi } from 'vitest';
import { leave } from './basics';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** A field on the page, with every blur and focusout the page hears of it counted. */
function field() {
  const input = document.createElement('input');
  document.body.append(input);
  const heard = { blur: 0, focusout: 0 };
  input.addEventListener('blur', () => {
    heard.blur += 1;
  });
  document.body.addEventListener('focusout', () => {
    heard.focusout += 1;
  });
  return { input, heard };
}

describe('leave', () => {
  it('takes focus off a field, and the page hears it once', () => {
    const { input, heard } = field();
    input.focus();

    leave(input);

    expect(document.activeElement).not.toBe(input);
    expect(heard).toEqual({ blur: 1, focusout: 1 });
  });

  it('tells the page itself where the browser moved focus off without a word', () => {
    const { input, heard } = field();
    input.focus();
    // As in a tab that isn't the focused window: no blur event comes.
    vi.spyOn(input, 'blur').mockImplementation(() => undefined);

    leave(input);

    expect(heard).toEqual({ blur: 1, focusout: 1 });
  });

  it('tells the page nothing of a field that hasn’t focus', () => {
    const { input, heard } = field();

    leave(input);

    expect(heard).toEqual({ blur: 0, focusout: 0 });
  });
});
