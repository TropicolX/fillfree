import { afterEach, describe, expect, it } from 'vitest';
import { shownChoice } from './choice';
import { snapshotOf } from './fields';
import { ElementIds } from './ids';

/*
 * What a custom list shows as chosen, read the way a person reads it: the words in the list's box
 * on its field's line. The markup is the shape real sites draw: a text
 * field a few pixels wide that stays empty, sharing a row with the choice or a placeholder.
 */

afterEach(() => {
  document.body.replaceChildren();
});

/** A page with this markup, and its list's field. */
function list(html: string): HTMLInputElement {
  document.body.innerHTML = html;
  const field = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (field === null) throw new Error('no list');
  return field;
}

/** A list in a field's wrapper, as a form lays one out: its label, then the list's own parts. */
const wrapped = (inside: string, attributes = '') => `
  <div class="field">
    <label id="country-label" for="country">Country</label>
    <div class="select">
      <div class="control" style="display: flex; align-items: center; height: 34px">
        ${inside}
        <input id="country" role="combobox" aria-labelledby="country-label" aria-expanded="false"
          style="width: 4px" ${attributes}>
      </div>
    </div>
  </div>`;

describe('the choice a custom list shows', () => {
  it('is the words beside a field that stays empty, and the field’s value as the form is read', () => {
    const field = list(wrapped('<div class="single-value">Sweden</div>'));

    expect(field.value).toBe('');
    expect(shownChoice(field)).toBe('Sweden');
    expect(snapshotOf(document, new ElementIds())).toMatchObject([
      { kind: 'combobox', label: 'Country', value: 'Sweden' },
    ]);
  });

  it('is the words of a chip, in a list that takes several, beside the chip’s control to take it out', () => {
    // As Greenhouse draws "Race or Ethnicity (optional)", measured.
    const field = list(
      wrapped(`
        <div class="select__multi-value" style="display: flex">
          <div class="select__multi-value__label">I don't wish to answer</div>
          <div role="button" class="select__multi-value__remove" aria-label="Remove I don't wish to answer">
            <button type="button" aria-label="Remove selection">×</button>
          </div>
        </div>`),
    );

    expect(shownChoice(field)).toBe("I don't wish to answer");
  });

  it('isn’t the placeholder the field names as describing it', () => {
    const field = list(
      wrapped(
        '<div id="country-placeholder">Pick where you live</div>',
        'aria-describedby="country-placeholder"',
      ),
    );

    expect(shownChoice(field)).toBe('');
  });

  it.each(['Select...', 'Select…', 'Choose an option', 'Please select', '--'])(
    'isn’t words that only ask for a choice: %s',
    (asking) => {
      expect(shownChoice(list(wrapped(`<div>${asking}</div>`)))).toBe('');
    },
  );

  it('isn’t a placeholder the field doesn’t name, when the element is called one', () => {
    // As older list libraries draw it: no `aria-describedby`, and words that aren't "Select...".
    const field = list(wrapped('<div class="select__placeholder">Where you live</div>'));

    expect(shownChoice(field)).toBe('');
    expect(snapshotOf(document, new ElementIds())).toMatchObject([{ value: '' }]);
  });

  it.each(['Search…', 'Search...', 'Start typing', 'Type to search', 'Enter a country', 'Search'])(
    'isn’t words that ask the person to type, with nothing marking them: %s',
    (asking) => {
      expect(shownChoice(list(wrapped(`<div>${asking}</div>`)))).toBe('');
    },
  );

  it.each(['Search engine', 'Typewriter repair', 'Enterprise sales', 'Type 2'])(
    'still reads a choice that only starts like such words: %s',
    (choice) => {
      expect(shownChoice(list(wrapped(`<div>${choice}</div>`)))).toBe(choice);
    },
  );

  it('leaves out what’s there for screen readers, and decoration', () => {
    const field = list(`
      <div class="field">
        <label for="country">Country</label>
        <div class="select">
          <span aria-live="polite">option Sweden, selected.</span>
          <span role="log">1 result available.</span>
          <div class="control" style="display: flex; align-items: center; height: 34px">
            <div>Sweden</div>
            <input id="country" role="combobox" aria-expanded="false" style="width: 4px">
            <div aria-hidden="true">▾</div>
          </div>
        </div>
      </div>`);

    expect(shownChoice(field)).toBe('Sweden');
  });

  it('isn’t an option of the list while it’s open', () => {
    const field = list(`
      <div class="field">
        <label for="country">Country</label>
        <div class="select">
          <div class="control" style="display: flex; align-items: center; height: 34px">
            <input id="country" role="combobox" aria-expanded="true" aria-controls="menu" style="width: 4px">
          </div>
          <div id="menu" role="listbox">
            <div role="option">Norway</div><div role="option">Sweden</div>
          </div>
        </div>
      </div>`);

    expect(shownChoice(field)).toBe('');
  });

  it('isn’t a hint under the field, which isn’t on its line', () => {
    const field = list(`
      <div class="field">
        <div class="select">
          <div class="control" style="height: 34px">
            <input role="combobox" aria-label="Country" aria-expanded="false" style="width: 4px">
          </div>
          <p>Start typing to search</p>
        </div>
      </div>`);

    expect(shownChoice(field)).toBe('');
  });

  it('isn’t a label’s words, another field’s, or a button’s beside it', () => {
    expect(
      shownChoice(
        list(
          '<div style="display: flex"><label for="c">Country</label><input id="c" role="combobox"></div>',
        ),
      ),
    ).toBe('');
    expect(
      shownChoice(
        list('<div style="display: flex"><input role="combobox"><button>Clear</button></div>'),
      ),
    ).toBe('');
    expect(
      shownChoice(
        list(
          '<label style="display: flex">Country <span>Sweden</span><input role="combobox"></label>',
        ),
      ),
    ).toBe('');
  });

  it('isn’t words the page keeps out of sight', () => {
    const field = list(wrapped('<div style="display: none">Norway</div>'));

    expect(shownChoice(field)).toBe('');
  });

  it('gives way to the field’s own words when it has some', () => {
    list(wrapped('<div>Sweden</div>', 'value="Swe"'));

    expect(snapshotOf(document, new ElementIds())).toMatchObject([{ value: 'Swe' }]);
  });
});
