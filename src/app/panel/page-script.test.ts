import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../../lib/logger';
import { holdsAForm } from '../../page/form-on-page';
import { formToAllowIn, putPageScriptIn, type Counting, type Putting } from './page-script';

/*
 * fillfree's page script put into a page of a site the person allowed, and the form on a page of
 * one they haven't, which the panel asks to be allowed on.
 */

const TAB = 7;
const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';

/**
 * The browser, with the tab at `url`, the employer's site allowed or not, and scripting that goes
 * in or `refuses`; what it was asked.
 */
function browserWith(url: string | undefined, refuses?: Error, allowed = true) {
  const put: unknown[] = [];
  const asked: string[][] = [];
  const api: Putting = {
    permissions: {
      contains: ({ origins }) => {
        asked.push(origins);
        return Promise.resolve(allowed);
      },
    },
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
  return { api, put, asked };
}

let unsink: (() => void) | undefined;
afterEach(() => {
  unsink?.();
  unsink = undefined;
});

describe('putting fillfree’s page script into a tab', () => {
  it('puts it into every frame of a page on a site the person allowed', async () => {
    const { api, put, asked } = browserWith(EMPLOYER);

    expect(await putPageScriptIn(TAB, api)).toBe(true);
    expect(asked).toEqual([['https://careers.practice-studio.example/*']]);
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

  it('leaves a page the browser shows fillfree for a press alone, as the page’s menu does', async () => {
    const { api, put } = browserWith(EMPLOYER, undefined, false);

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

/**
 * The browser beside a page the press of fillfree's icon let it into: the tab at `url`, its site
 * allowed or not, and the page's count of its fields, `holds`, or a refusal; what was counted.
 */
function countingWith(
  url: string | undefined,
  {
    allowed = false,
    holds = true,
    refuses,
  }: { allowed?: boolean; holds?: boolean; refuses?: Error },
) {
  const counted: unknown[] = [];
  const api: Counting = {
    permissions: { contains: () => Promise.resolve(allowed) },
    tabs: { get: () => Promise.resolve(url === undefined ? {} : { url }) },
    scripting: {
      executeScript: (injection) => {
        counted.push(injection);
        return refuses === undefined
          ? Promise.resolve([{ result: holds }])
          : Promise.reject(refuses);
      },
    },
  };
  return { api, counted };
}

describe('a form on a site the person hasn’t allowed', () => {
  it('is the page’s, where the press let fillfree in and the page holds a form', async () => {
    const { api, counted } = countingWith(EMPLOYER, {});

    expect(await formToAllowIn(TAB, api)).toBe(EMPLOYER);
    // Counted in the page's own document, and nothing else put in.
    expect(counted).toEqual([{ target: { tabId: TAB }, func: holdsAForm }]);
  });

  it('isn’t, where the page holds no form', async () => {
    const { api } = countingWith(EMPLOYER, { holds: false });

    expect(await formToAllowIn(TAB, api)).toBeUndefined();
  });

  it.each([
    ['a site the person allowed, which the page script reads', EMPLOYER, true],
    ['a tab whose address the browser keeps from fillfree', undefined, false],
    ['a board’s page', 'https://jobs.lever.co/practice-studio/4100', false],
    ['a feed’s site', 'https://remoteok.com/remote-jobs/4100', false],
  ])('isn’t on %s, and nothing is counted there', async (_what, url, allowed) => {
    const { api, counted } = countingWith(url, { allowed });

    expect(await formToAllowIn(TAB, api)).toBeUndefined();
    expect(counted).toEqual([]);
  });

  it('isn’t where the browser won’t let the count in, and says why', async () => {
    const logged: { level: string; message: string; details: unknown[] }[] = [];
    unsink = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const { api } = countingWith('https://chromewebstore.google.com/category/extensions', {
      refuses: new Error('The extensions gallery cannot be scripted.'),
    });

    expect(await formToAllowIn(TAB, api)).toBeUndefined();
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Page script: the browser didn’t let fillfree count the page’s fields'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toContain('cannot be scripted');
  });
});
