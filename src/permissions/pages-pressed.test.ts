import { describe, expect, it } from 'vitest';
import { pagesPressed } from './pages-pressed';

/* The pages the person pressed fillfree's icon on. */

const SITE = 'https://northwind.bamboohr.com';

/** The pages pressed, where the browser lets fillfree into `sites` with no press. */
function pressedWith(...sites: string[]) {
  const kept: Record<string, unknown> = {};
  return pagesPressed(
    { contains: ({ origins }) => Promise.resolve(origins.every((each) => sites.includes(each))) },
    {
      get: (key) => Promise.resolve(key in kept ? { [key]: kept[key] } : {}),
      set: (items) => Promise.resolve(void Object.assign(kept, items)),
    },
  );
}

describe('a page the person pressed the icon on', () => {
  it('is one on a site the browser shows fillfree only for a press', async () => {
    expect(await pressedWith().has(7, 'https://careers.kelpline.example/jobs/1')).toBe(true);
  });

  it('is one on a site it’s let in on only once they’ve pressed the icon there', async () => {
    const pressed = pressedWith(`${SITE}/*`);
    expect(await pressed.has(7, `${SITE}/careers/41`)).toBe(false);

    await pressed.keep(7, `${SITE}/careers/41`);

    expect(await pressed.has(7, `${SITE}/careers/41`)).toBe(true);
    // The browser's own leave from a press goes on to the site's other pages in that tab.
    expect(await pressed.has(7, `${SITE}/careers/42?source=list`)).toBe(true);
  });

  it('isn’t the same site’s page in another tab, nor another site’s in this one', async () => {
    const other = 'https://kelpline.bamboohr.com';
    const pressed = pressedWith(`${SITE}/*`, `${other}/*`);
    await pressed.keep(7, `${SITE}/careers/41`);

    expect(await pressed.has(8, `${SITE}/careers/41`)).toBe(false);
    expect(await pressed.has(7, `${other}/careers/41`)).toBe(false);

    await pressed.keep(7, `${other}/careers/41`);
    expect(await pressed.has(7, `${other}/careers/41`)).toBe(true);
    expect(await pressed.has(7, `${SITE}/careers/41`)).toBe(false);
  });
});
