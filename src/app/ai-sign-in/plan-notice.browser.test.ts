import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { usePlanNotice } from './plan-notice';

/* OpenAI's notice that the plan is in use: once, before whatever they go on to. */

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Settings = Parameters<typeof usePlanNotice>[0];

/** A place to go on from, where the notice was `shown` before or can't be looked up. */
function show(shown: boolean | 'unread', canKeep = true) {
  const kept: unknown[] = [];
  let went = 0;
  const settings = {
    get: () => (shown === 'unread' ? Promise.reject(new Error('No.')) : Promise.resolve(shown)),
    set: (...given: unknown[]) => {
      kept.push(given);
      return canKeep ? Promise.resolve() : Promise.reject(new Error('No room.'));
    },
  } as unknown as Settings;
  function Place() {
    const { before, notice } = usePlanNotice(settings);
    const goOn = () => {
      went += 1;
    };
    const onClick = () => {
      before(goOn);
    };
    return createElement('main', null, createElement('button', { onClick }, 'Go on'), notice);
  }
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const here = root;
  flushSync(() => {
    here.render(createElement(Place));
  });
  return { kept, went: () => went };
}

const notice = () => page.getByRole('dialog', { name: 'You’re using your ChatGPT plan' });
const press = (name: string) => userEvent.click(page.getByRole('button', { name, exact: true }));

it('is read before they go on, the first time, and kept as read', async () => {
  const place = show(false);
  await press('Go on');
  await expect.element(notice()).toBeVisible();
  expect(place.went()).toBe(0);
  await press('Got it');
  await expect.poll(place.went).toBe(1);
  await expect.element(notice()).not.toBeInTheDocument();
  expect(place.kept).toEqual([['chatGptPlanNoticeShown', true]]);
});

it.each([
  ['once it’s been read', true],
  ['where it can’t be looked up', 'unread'],
] as const)('holds nobody up %s', async (_, shown) => {
  const place = show(shown);
  await press('Go on');
  await expect.poll(place.went).toBe(1);
  expect(notice().elements()).toEqual([]);
});

it('lets them go on where this computer couldn’t keep that it’s been read', async () => {
  const place = show(false, false);
  await press('Go on');
  await press('Got it');
  await expect.poll(place.went).toBe(1);
});
