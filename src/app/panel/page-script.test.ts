import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../../lib/logger';
import { putPageScriptIn, type Putting } from './page-script';

/* fillfree's page script put into a page of a site the person allowed. */

const TAB = 7;
const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';

/** The browser, with the tab at `url` and scripting that goes in or `refuses`; what it was asked. */
function browserWith(url: string | undefined, refuses?: Error) {
  const put: unknown[] = [];
  const api: Putting = {
    tabs: {
      get: (tabId) =>
        tabId === TAB
          ? Promise.resolve(url === undefined ? {} : { url })
          : Promise.reject(new Error('No tab with id: 9.')),
    },
    scripting: {
      executeScript: (injection) => {
        put.push(injection);
        return refuses === undefined ? Promise.resolve([]) : Promise.reject(refuses);
      },
    },
  };
  return { api, put };
}

let unsink: (() => void) | undefined;
afterEach(() => {
  unsink?.();
  unsink = undefined;
});

describe('putting fillfree’s page script into a tab', () => {
  it('puts it into every frame of a page on a site the person allowed', async () => {
    const { api, put } = browserWith(EMPLOYER);

    expect(await putPageScriptIn(TAB, api)).toBe(true);
    expect(put).toEqual([
      { target: { tabId: TAB, allFrames: true }, files: ['/content-scripts/job-page.js'] },
    ]);
  });

  it.each([
    ['a tab whose address the browser keeps from fillfree', undefined],
    [
      'a board’s page, which has it from the manifest',
      'https://jobs.lever.co/practice-studio/4100',
    ],
    ['a feed’s site', 'https://remoteok.com/remote-jobs/4100'],
    ['the browser’s own page', 'chrome://newtab/'],
  ])('leaves %s alone', async (_what, url) => {
    const { api, put } = browserWith(url);

    expect(await putPageScriptIn(TAB, api)).toBe(false);
    expect(put).toEqual([]);
  });

  it('puts nothing into a tab that has gone', async () => {
    const { api, put } = browserWith(EMPLOYER);

    expect(await putPageScriptIn(9, api)).toBe(false);
    expect(put).toEqual([]);
  });

  it('says so where the browser won’t let it in, with why', async () => {
    const logged: { level: string; message: string; details: unknown[] }[] = [];
    unsink = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const { api } = browserWith(EMPLOYER, new Error('Cannot access contents of the page.'));

    expect(await putPageScriptIn(TAB, api)).toBe(false);
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Page script: the browser didn’t let fillfree’s script into the page'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toContain('Cannot access contents of the page.');
  });
});
