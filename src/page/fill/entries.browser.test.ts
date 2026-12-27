import { afterEach, describe, expect, it, vi } from 'vitest';
import { sectionNamed } from '../sites/entries';
import { ElementIds } from '../snapshot/ids';
import { putAway, takeOut } from './entries';

/*
 * A job or a school put away with the form's own button, and taken out again, on a page that
 * takes them one at a time as Workable does: the one that's open on top, and those that are in
 * under it as lines of words.
 */

const WORKABLE = 'apply.workable.com';

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * A form's jobs. Its "Update" puts the open one away on top a moment later, as a page's script
 * does, unless its title is empty; each line's "Delete" takes that one out.
 */
function jobs(titles: string[], open?: string, { slow = 0, type = 'button' } = {}) {
  const sent = vi.fn((event: Event) => {
    event.preventDefault();
  });
  document.body.innerHTML = `<form><div data-ui="experience"><ul></ul></div></form>`;
  document.querySelector('form')?.addEventListener('submit', sent);
  let now = open;
  const draw = () => {
    const list = document.querySelector('ul');
    if (list === null) return;
    list.innerHTML = titles
      .map(
        (title) => `<li><div data-ui="group">
          <dl><dt>Title</dt><dd data-ui="title">${title}</dd></dl>
          <a role="button" data-ui="remove-section">Delete</a></div></li>`,
      )
      .join('');
    if (now !== undefined) {
      list.insertAdjacentHTML(
        'afterbegin',
        `<li><div data-ui="editor"><label>Title <input value="${now}"></label>
          <button type="${type}" data-ui="save-section">Update</button></div></li>`,
      );
    }
    list.querySelector('button')?.addEventListener('click', () => {
      const title = list.querySelector('input')?.value ?? '';
      if (title === '') return;
      titles.unshift(title);
      now = undefined;
      setTimeout(draw, slow);
    });
    for (const [at, button] of [...list.querySelectorAll('a')].entries()) {
      button.addEventListener('click', () => {
        titles.splice(at, 1);
        setTimeout(draw, slow);
      });
    }
  };
  draw();
  const section = () => sectionNamed(document, 'Experience', WORKABLE);
  const field = () => document.querySelector('input') ?? undefined;
  return { titles, sent, section, put: () => putAway(field(), section()) };
}

const line = (title: string) => [{ label: 'title', value: title }];
/** What's said of one that was put away, by its title. */
const away = (title: string) => ({ done: true, section: 'Experience', line: line(title) });

describe('a job put away on a form that takes them one at a time', () => {
  it('is in once its line shows, and that’s what’s said of it', async () => {
    const { put, titles } = jobs(['Deckhand'], 'Harbour Pilot', { slow: 60 });

    expect(await put()).toEqual(away('Harbour Pilot'));
    expect(titles).toEqual(['Harbour Pilot', 'Deckhand']);
  });

  it('is told from one just like it that was in before', async () => {
    const { put, titles } = jobs(['Deckhand', 'Purser'], 'Deckhand');

    expect(await put()).toEqual(away('Deckhand'));
    expect(titles).toHaveLength(3);
  });

  it('is still open where the form keeps it, as with no title', async () => {
    const { put, titles } = jobs(['Deckhand'], '');

    expect(await put()).toEqual({ done: false, why: 'refused' });
    expect(titles).toEqual(['Deckhand']);
  });

  it('is never put away by a button that would send the form, nor where none is open', async () => {
    const sending = jobs([], 'Harbour Pilot', { type: 'submit' });
    expect(await sending.put()).toEqual({ done: false, why: 'gone' });
    expect(sending.sent).not.toHaveBeenCalled();

    const { section } = jobs(['Deckhand']);
    expect(await putAway(document.body, section())).toEqual({ done: false, why: 'gone' });
    // Any field of a form that shows them all.
    expect(await putAway(document.body)).toEqual({ done: false, why: 'gone' });
    expect(await putAway(undefined)).toEqual({ done: false, why: 'gone' });
  });
});

describe('a job taken out again', () => {
  const ids = new ElementIds();

  it('is the one whose line says the same, wherever it is by now', async () => {
    const { section, titles } = jobs(['Purser', 'Deckhand', 'Harbour Pilot'], undefined, {
      slow: 60,
    });

    expect(await takeOut(section(), line('Deckhand'), ids)).toEqual({ done: true });
    expect(titles).toEqual(['Purser', 'Harbour Pilot']);
  });

  it('is left where the person has changed it, or its button does nothing', async () => {
    const { section, titles } = jobs(['Senior Deckhand']);
    expect(await takeOut(section(), line('Deckhand'), ids)).toEqual({
      done: false,
      why: 'changed',
    });
    expect(titles).toEqual(['Senior Deckhand']);

    document.querySelector('a')?.remove();
    // Still there, and said where, to be shown.
    const kept = await takeOut(section(), line('Senior Deckhand'), ids);
    expect(kept).toMatchObject({ done: false, why: 'not-yet' });
    expect(ids.elementOf('at' in kept ? (kept.at ?? '') : '')?.textContent).toContain(
      'Senior Deckhand',
    );
    expect(await takeOut(undefined, line('Deckhand'), ids)).toEqual({ done: false, why: 'gone' });
  });
});
