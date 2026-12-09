import { afterEach, describe, expect, it } from 'vitest';
import { siteListOf } from './lists';

/* A list a site draws under a box with no roles to find it by: found by the site's own names. */

afterEach(() => {
  document.body.replaceChildren();
});

/** A location box as Lever writes one, with these places showing. */
function leverBox(places: readonly string[], drawn = true) {
  const root = document.createElement('div');
  root.innerHTML = `
    <label>Current location
      <div>
        <input type="text" name="location">
        <input type="hidden" name="selectedLocation">
        <div class="dropdown-container" ${drawn ? '' : 'style="display: none"'}>
          <div class="dropdown-results">
            ${places.map((place, index) => `<div id="location-${String(index)}" class="dropdown-location">${place}</div>`).join('')}
          </div>
          <div class="dropdown-no-results" style="display: none">No location found.</div>
        </div>
      </div>
    </label>
    <label>Current company <input type="text" name="org"></label>`;
  document.body.append(root);
  const box = root.querySelector('input[name="location"]');
  const other = root.querySelector('input[name="org"]');
  if (box === null || other === null) throw new Error('no box');
  return { root, box, other };
}

const words = (results: readonly Element[] | undefined) =>
  results?.map((result) => result.textContent);

describe('a site’s own list', () => {
  it('is found for Lever’s location box, with the results it shows now', () => {
    const { box } = leverBox(['Ystad, SWE', 'Ystad, Skåne, SWE']);

    expect(words(siteListOf(box, 'jobs.lever.co')?.results())).toEqual([
      'Ystad, SWE',
      'Ystad, Skåne, SWE',
    ]);
    expect(words(siteListOf(box, 'jobs.eu.lever.co')?.results())).toHaveLength(2);
  });

  it('shows no results while the site hasn’t drawn its dropdown', () => {
    const { box } = leverBox(['Ystad, SWE'], false);

    expect(siteListOf(box, 'jobs.lever.co')?.results()).toEqual([]);
  });

  it('says when the site found nothing, once the site says so', () => {
    const { root, box } = leverBox([]);
    const list = siteListOf(box, 'jobs.lever.co');
    expect(list?.none()).toBe(false);

    root.querySelector<HTMLElement>('.dropdown-no-results')?.style.removeProperty('display');
    expect(list?.none()).toBe(true);
  });

  it('has answered once it shows results that weren’t there when the typing began', () => {
    const { root, box } = leverBox([]);
    const answered = siteListOf(box, 'jobs.lever.co')?.watch();
    expect(answered?.()).toBe(false);

    const result = document.createElement('div');
    result.className = 'dropdown-location';
    result.textContent = 'Ystad, SWE';
    root.querySelector('.dropdown-results')?.append(result);
    expect(answered?.()).toBe(true);
  });

  it('doesn’t take what an earlier lookup left for its answer: results, or its “nothing” sign', () => {
    const { root, box } = leverBox(['Portland, OR, USA', 'Portland, ME, USA']);
    const none = root.querySelector<HTMLElement>('.dropdown-no-results');
    const results = root.querySelector('.dropdown-results');
    if (none === null || results === null) throw new Error('no dropdown');

    // Old results still drawn: no answer until the site draws its own again.
    const afterResults = siteListOf(box, 'jobs.lever.co')?.watch();
    expect(afterResults?.()).toBe(false);
    results.innerHTML = '<div class="dropdown-location">Ystad, SWE</div>';
    expect(afterResults?.()).toBe(true);

    // An old "nothing found" still drawn: no answer while it only stays as it was, and an
    // answer once the site has taken it down and put it up again, or drawn results.
    results.replaceChildren();
    none.style.removeProperty('display');
    const afterNone = siteListOf(box, 'jobs.lever.co')?.watch();
    expect(afterNone?.()).toBe(false);
    none.style.display = 'none';
    expect(afterNone?.()).toBe(false);
    none.style.removeProperty('display');
    expect(afterNone?.()).toBe(true);
  });

  it('hasn’t answered while the site says it’s still looking', () => {
    const { root, box } = leverBox([]);
    const loading = document.createElement('div');
    loading.className = 'dropdown-loading-results';
    loading.textContent = 'Loading';
    root.querySelector('.dropdown-container')?.append(loading);
    const answered = siteListOf(box, 'jobs.lever.co')?.watch();

    root
      .querySelector('.dropdown-results')
      ?.insertAdjacentHTML('beforeend', '<div class="dropdown-location">Ystad, SWE</div>');
    expect(answered?.()).toBe(false);
    loading.style.display = 'none';
    expect(answered?.()).toBe(true);
  });

  it('is nothing on another site, or for another box on that one', () => {
    const { box, other } = leverBox(['Ystad, SWE']);

    expect(siteListOf(box, 'careers.example.com')).toBeUndefined();
    expect(siteListOf(other, 'jobs.lever.co')).toBeUndefined();
    // Where this test runs isn't Lever either.
    expect(siteListOf(box)).toBeUndefined();
  });
});
