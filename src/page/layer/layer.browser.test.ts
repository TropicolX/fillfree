import { afterEach, describe, expect, it } from 'vitest';
import { isLinkedIn, openLayer } from './layer';

/* fillfree's layer on a job site (SPEC 2.6), on a real page in the browser. */

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll('style[data-test]').forEach((style) => {
    style.remove();
  });
});

/** The page's own styles, as a site might write them. */
function pageStyles(css: string) {
  const style = document.createElement('style');
  style.dataset['test'] = '';
  style.textContent = css;
  document.head.append(style);
}

describe('fillfree’s layer on a job site', () => {
  it('is one bare div at the end of the page, its closed root out of the page’s reach', () => {
    document.body.innerHTML = '<form><label>Name <input></label></form>';

    const layer = openLayer(document, '.mark { color: red; }', 'jobs.example.com');

    const host = document.body.lastElementChild;
    expect(host?.tagName).toBe('DIV');
    // No id, class, attribute or inline style, and nothing in it the page can see.
    expect(host?.attributes).toHaveLength(0);
    expect(host?.childNodes).toHaveLength(0);
    expect(host?.shadowRoot).toBeNull();
    // fillfree draws in its own root, with its styles written out there.
    expect(layer?.root.querySelector('style')?.textContent).toContain('.mark { color: red; }');
    // The body, where the layer is: the test page's own head names the project's folder.
    expect(document.body.outerHTML).not.toMatch(/extension:\/\/|fillfree/);
  });

  it('takes no room and no clicks, whatever the page’s own styles say of a div', () => {
    document.body.innerHTML = '<p>Before</p><button>After</button>';
    pageStyles('body > div { display: block; height: 400px; margin: 40px; padding: 30px; }');
    openLayer(document, '', 'jobs.example.com');

    // Out of the page's flow, with no box of its own: nothing on the page can move for it. (The
    // page's height can't show it here: a page shorter than the window is the window's height.)
    const host = document.body.lastElementChild as HTMLElement;
    const style = getComputedStyle(host);
    expect([style.position, style.margin, style.padding]).toEqual(['fixed', '0px', '0px']);
    expect(host.getBoundingClientRect().toJSON()).toMatchObject({ width: 0, height: 0 });
    expect(style.pointerEvents).toBe('none');
  });

  it('is taken off the page whole when it closes', () => {
    document.body.innerHTML = '<p>The form</p>';
    const page = document.body.innerHTML;

    openLayer(document, '', 'jobs.example.com')?.close();

    expect(document.body.innerHTML).toBe(page);
  });

  it('is never opened on LinkedIn, where all of fillfree is in the side panel', () => {
    document.body.innerHTML = '<p>A job</p>';

    expect(openLayer(document, '', 'www.linkedin.com')).toBeUndefined();
    expect(document.body.children).toHaveLength(1);
    expect(isLinkedIn('linkedin.com')).toBe(true);
    expect(isLinkedIn('uk.linkedin.com')).toBe(true);
    // A name that only ends the same way isn't LinkedIn.
    expect(isLinkedIn('notlinkedin.com')).toBe(false);
  });
});
