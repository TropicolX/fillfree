import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../../lib/logger';
import { holdsAForm } from '../../page/form-on-page';
import {
  formToAllowIn,
  isToAsk,
  putPageScriptIn,
  typedInPage,
  type Counting,
  type Putting,
} from './page-script';

/*
 * fillfree's page script put into a page of a site the person allowed, and the form on a page of
 * one they haven't, which the panel asks to be allowed on.
 */

const TAB = 7;
const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';
const BOARD = 'https://jobs.lever.co/practice-studio/4100/apply';

/**
 * The browser, with the tab at `url`, the employer's site allowed or not, and scripting that goes
 * in or `refuses`; what it was asked.
 */
function browserWith(
  url: string | undefined,
  refuses?: Error,
  allowed = true,
  status = 'complete',
) {
  const put: unknown[] = [];
  const asked: string[] = [];
  const api: Putting = {
    mayUse: (address) => {
      asked.push(address);
      return Promise.resolve(allowed);
    },
    tabs: {
      get: (tabId) =>
        tabId === TAB
          ? Promise.resolve(url === undefined ? { status } : { url, status })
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
    expect(asked).toEqual([EMPLOYER]);
    expect(put).toEqual([
      { target: { tabId: TAB, allFrames: true }, files: ['/content-scripts/job-page.js'] },
    ]);
  });

  it('puts it into a board’s application page that came without it, so nothing typed is lost', async () => {
    const { api, put } = browserWith(BOARD, undefined, false);

    expect(await putPageScriptIn(TAB, api)).toBe(true);
    expect(put).toHaveLength(1);
  });

  it('leaves a board’s page still loading to the manifest, which puts it in', async () => {
    const { api, put } = browserWith(BOARD, undefined, false, 'loading');

    expect(await putPageScriptIn(TAB, api)).toBe(false);
    expect(put).toEqual([]);
  });

  it.each([
    ['a tab whose address the browser keeps from fillfree', undefined],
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

describe('a site to ask the person for', () => {
  it('is one fillfree could be allowed on and isn’t', async () => {
    const { api, asked } = browserWith(EMPLOYER, undefined, false);

    expect(await isToAsk(EMPLOYER, api)).toBe(true);
    expect(asked).toEqual([EMPLOYER]);
    expect(await isToAsk(EMPLOYER, browserWith(EMPLOYER).api)).toBe(false);
  });

  it.each([
    ['a board’s page, allowed from the start', 'https://jobs.lever.co/practice-studio/4100'],
    ['a feed’s site', 'https://remoteok.com/remote-jobs/4100'],
    ['the browser’s own page', 'chrome://newtab/'],
  ])('isn’t %s, and the browser isn’t asked of it', async (_what, address) => {
    const { api, asked } = browserWith(address, undefined, false);

    expect(await isToAsk(address, api)).toBe(false);
    expect(asked).toEqual([]);
  });

  it('isn’t one the browser can’t say of, and says why', async () => {
    const logged: { level: string; message: string; details: unknown[] }[] = [];
    unsink = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const mayUse = () => Promise.reject(new Error('Invalid value for origin.'));

    expect(await isToAsk(EMPLOYER, { mayUse })).toBe(false);
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Page script: the browser didn’t say whether a site is allowed'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toContain('Invalid value for origin.');
  });
});

/**
 * The browser beside a page fillfree's icon was pressed on, or wasn't: the tab at `url`, its site
 * allowed or not, and the page's count of its fields, `holds`, or a refusal; what was counted.
 */
function countingWith(
  url: string | undefined,
  {
    allowed = false,
    pressed = true,
    holds = true,
    refuses,
  }: { allowed?: boolean; pressed?: boolean; holds?: boolean; refuses?: Error },
) {
  const counted: unknown[] = [];
  const api: Counting = {
    mayUse: () => Promise.resolve(allowed),
    pressedOn: (tabId, address) => Promise.resolve(pressed && tabId === TAB && address === url),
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

  it('isn’t, and nothing is counted, where the browser shows fillfree the page with no press', async () => {
    const { api, counted } = countingWith('https://northwind.bamboohr.com/careers/41', {
      pressed: false,
    });

    expect(await formToAllowIn(TAB, api)).toBeUndefined();
    expect(counted).toEqual([]);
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

describe('whether a page holds anything a person put in', () => {
  const scripting = (answer: () => Promise<{ result?: unknown }[]>) => ({ executeScript: answer });

  it.each([
    ['isn’t so where no frame does', [{ result: false }, { result: false }], false],
    ['is so where one frame does', [{ result: false }, { result: true }], true],
    ['is so where a frame can’t say', [{ result: false }, {}], true],
    ['is so where no frame answers', [], true],
  ])('%s', async (_what, frames, typed) => {
    expect(
      await typedInPage(
        TAB,
        scripting(() => Promise.resolve(frames)),
      ),
    ).toBe(typed);
  });

  it('is so where the browser won’t let fillfree look', async () => {
    unsink = setLogSink(() => undefined);
    const refuses = scripting(() =>
      Promise.reject(new Error('Cannot access contents of the page.')),
    );

    expect(await typedInPage(TAB, refuses)).toBe(true);
  });
});
