import { expect, test } from './fixtures';
import { findTraces } from './page-traces';
import { askPage, LEVER, LINKEDIN, openStandIn, siteSaw } from './sites';

/*
 * What the auto-apply agent may press on a page, read and pressed by fillfree's script there,
 * and none of it on LinkedIn, where the agent never works (SPEC 2.4).
 */

test('on LinkedIn, the script reads no button for the agent, and presses and scrolls nothing, whatever asks', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, LINKEDIN);
  await page.getByRole('button', { name: 'Easy Apply' }).click();
  const step = page.getByRole('dialog').getByRole('heading', { level: 3 });
  await expect(step).toHaveText('Contact info');
  // The fields' IDs are given as the page is read.
  await askPage(serviceWorker, LINKEDIN, 'readPage');

  expect(await askPage(serviceWorker, LINKEDIN, 'readActions')).toEqual({
    ok: true,
    value: { actions: [] },
  });
  // Whatever ID is asked, it's refused before it's looked for.
  for (let n = 1; n <= 40; n += 1) {
    expect(await askPage(serviceWorker, LINKEDIN, 'pressAction', { id: `e${String(n)}` })).toEqual({
      ok: true,
      value: { done: false, why: 'refused' },
    });
  }
  expect(await askPage(serviceWorker, LINKEDIN, 'scrollPage', { direction: 'down' })).toEqual({
    ok: true,
    value: { done: false },
  });

  await expect(step).toHaveText('Contact info');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(findTraces)).toEqual([]);
  expect((await siteSaw(page)).submissions).toBe(0);
});

test('on Lever, the button a person presses to send is marked, and the form’s own hidden submit isn’t shown', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, LEVER);

  const reply = (await askPage(serviceWorker, LEVER, 'readActions')) as {
    value: { actions: { id: string; label: string; submits: boolean }[] };
  };

  // Measured on Lever: the button a person presses is `type="button"`, and the form's real
  // submit isn't drawn.
  const sending = reply.value.actions.filter(({ submits }) => submits);
  expect(sending.map(({ label }) => label)).toEqual(['Submit application']);
  expect(reply.value.actions.map(({ label }) => label)).not.toContain('Submit');
  expect((await siteSaw(page)).submissions).toBe(0);
});
