import { afterEach, describe, expect, it } from 'vitest';
import { holdsTyped } from './typed-on-page';

/* Whether a page holds anything a person put in, over real fields in a real browser. */

const draw = (html: string) => {
  document.body.innerHTML = html;
};
const field = (query: string) => {
  const found = document.querySelector<HTMLInputElement>(query);
  if (found === null) throw new Error(`No ${query}`);
  return found;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('holdsTyped', () => {
  it('isn’t so on a form nobody has touched', () => {
    draw(`
      <form>
        <input type="hidden" value="token" /><input type="submit" value="Apply" />
        <input type="range" value="3" /><input type="search" value="harbour" />
        <input name="first" /><textarea></textarea>
        <input type="checkbox" /><input type="radio" /><input type="file" />
        <select><option>Select</option><option>Norway</option></select>
        <select><option>Select</option><option selected>Norway</option></select>
        <div contenteditable="true"> </div><textarea> </textarea>
      </form>`);

    expect(holdsTyped()).toBe(false);
  });

  it.each([
    ['words in a field', '<input name="first" />', () => (field('input').value = 'Alex')],
    [
      'words in a longer box',
      '<textarea></textarea>',
      () => (field('textarea').value = 'I ran the docks.'),
    ],
    ['a tick', '<input type="checkbox" />', () => (field('input').checked = true)],
    [
      'a choice from a list',
      '<select><option>Select</option><option>Norway</option></select>',
      () => (field('select').value = 'Norway'),
    ],
    [
      'words in a box the page writes in itself',
      '<div contenteditable="true"></div>',
      () => (field('div').textContent = 'I ran the docks.'),
    ],
  ])('is so with %s', (_, html, put) => {
    draw(html);
    expect(holdsTyped()).toBe(false);
    put();

    expect(holdsTyped()).toBe(true);
  });

  it('is so with a file chosen, though its field is hidden behind the site’s own button', () => {
    draw('<input type="file" style="display: none" />');
    const files = new DataTransfer();
    files.items.add(new File(['resume'], 'resume.pdf'));
    field('input').files = files.files;

    expect(holdsTyped()).toBe(true);
  });

  it.each([
    '<input name="country" style="display: none" value="Norway" />',
    '<input type="checkbox" style="display: none" checked />',
    '<div hidden><div contenteditable="true">I ran the docks.</div></div>',
  ])('doesn’t count a field the page keeps out of sight: %s', (html) => {
    draw(html);

    expect(holdsTyped()).toBe(false);
  });
});
