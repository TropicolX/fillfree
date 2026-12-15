import { afterEach, describe, expect, it } from 'vitest';
import { holdsAForm } from './form-on-page';

/* Whether a page holds a form, counted where fillfree may not read the site yet. */

afterEach(() => {
  document.body.replaceChildren();
});

const page = (html: string) => {
  document.body.innerHTML = html;
};

describe('whether a page holds a form', () => {
  it('counts an application’s fields', () => {
    page(`
      <label>First name <input name="given"></label>
      <label>Email <input type="email" name="email"></label>
      <label>Why us? <textarea name="why"></textarea></label>
    `);

    expect(holdsAForm()).toBe(true);
  });

  it('counts a resume’s file field alone, hidden behind a button of the site’s own', () => {
    page(`<input type="file" name="cv" style="display: none"><button>Upload your CV</button>`);

    expect(holdsAForm()).toBe(true);
  });

  it('leaves out a search box, a sign-in and a newsletter’s box', () => {
    page(`
      <input type="search" name="q">
      <form><input type="email" name="user"><input type="password" name="secret"></form>
      <form><input type="email" name="news"><button>Sign up</button></form>
    `);

    expect(holdsAForm()).toBe(false);
  });

  it('leaves out a cookie banner’s switches and a filter list’s boxes and round buttons', () => {
    page(`
      <form aria-label="Cookies">
        <label><input type="checkbox" checked disabled> Needed</label>
        <label><input type="checkbox" name="analytics"> Analytics</label>
        <label><input type="checkbox" name="ads"> Ads</label>
        <label><input type="checkbox" name="social"> Social</label>
      </form>
      <fieldset><legend>Job type</legend>
        <label><input type="checkbox" name="type" value="full"> Full time</label>
        <label><input type="checkbox" name="type" value="part"> Part time</label>
      </fieldset>
      <fieldset><legend>Posted</legend>
        <label><input type="radio" name="when" value="day"> Today</label>
        <label><input type="radio" name="when" value="week"> This week</label>
      </fieldset>
    `);

    expect(holdsAForm()).toBe(false);
  });

  it('leaves out fields that are hidden, or switched off', () => {
    page(`
      <input type="hidden" name="token" value="t">
      <input name="a" style="display: none">
      <input name="b" disabled>
      <select name="c" disabled><option>One</option></select>
      <input name="d">
    `);

    expect(holdsAForm()).toBe(false);
  });

  it('says no for a page with nothing to fill', () => {
    page(`<h1>Our story</h1><p>Practice Studio builds harbour tools.</p>`);

    expect(holdsAForm()).toBe(false);
  });
});
