import type { Frame, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { findTraces } from './page-traces';
import { giveResume } from './onboarding-steps';
import {
  askShowingTab,
  EMBEDDED,
  EMBEDDED_TAB,
  openStandIn,
  panelBeside,
  type ReadField,
  runStatus,
} from './sites';

/*
 * A board's form embedded in an employer's own careers page: the form is in a frame
 * from the board's host, which fillfree already requires, on a page of a site it has no access to
 * (SPEC 2.7). fillfree's script runs in that frame and answers under a name of its own.
 */

interface Read {
  ok: true;
  value: { frame: string; title: string; fields: ReadField[] };
}

/** The frame the board's form is in. */
function formFrame(page: Page): Frame {
  const frame = page.frames().find((each) => each.url().includes('job-boards.greenhouse.io'));
  if (frame === undefined) throw new Error('The page has no frame from the board.');
  return frame;
}

/** What the stand-in's own script, in its frame, has as its state. */
const stateIn = (frame: Frame): Promise<Record<string, string>> =>
  frame.evaluate(
    () =>
      (window as unknown as { practiceStudio: { state: Record<string, string> } }).practiceStudio
        .state,
  );

test('reads the form in the frame it’s in, and nothing of the employer’s own page', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, EMBEDDED);
  await expect(formFrame(page).getByLabel('First Name')).toBeVisible();

  const read = (await askShowingTab(serviceWorker, 'readPage')) as Read;

  // The board's sixteen questions, read by the script in the frame, which says its name.
  expect(read.value.title).toBe('Job Application for Harbour Pilot at Practice Studio');
  expect(read.value.fields).toHaveLength(16);
  expect(read.value.frame).toMatch(/^[0-9a-f-]{36}$/);
  // The employer's own newsletter box isn't among them: no script of fillfree's is on that page.
  expect(read.value.fields.map(({ label }) => label)).not.toContain('Get our news');
  // Asked to leave that frame out, nobody answers: the frame's is the only script in the tab.
  expect(
    await askShowingTab(serviceWorker, 'readPage', {}, { notTo: [read.value.frame] }),
  ).toBeUndefined();
});

test('fills a field in the frame when the message is for its script, and not when it’s for another', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, EMBEDDED);
  const frame = formFrame(page);
  await expect(frame.getByLabel('First Name')).toBeVisible();
  const read = (await askShowingTab(serviceWorker, 'readPage')) as Read;
  const first = read.value.fields.find(({ label }) => label === 'First Name');
  const fill = { id: first?.id, fit: { kind: 'text', text: 'Linnea', sure: true } };

  // For a script of another name: nobody takes it, and nothing is filled.
  expect(
    await askShowingTab(serviceWorker, 'fillField', fill, { to: 'another-frame' }),
  ).toBeUndefined();
  expect((await stateIn(frame))['first_name']).toBe('');

  expect(await askShowingTab(serviceWorker, 'fillField', fill, { to: read.value.frame })).toEqual({
    ok: true,
    value: { done: true, value: 'Linnea' },
  });
  expect((await stateIn(frame))['first_name']).toBe('Linnea');
});

test('leaves the employer’s page as it was, and says nothing to it or to the frame’s own scripts', async ({
  page,
  serviceWorker,
}) => {
  // Both pages' own scripts, there first, hear every message to their windows.
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.defineProperty(window, 'heardFromAnExtension', { value: heard });
    window.addEventListener('message', (event) => {
      heard.push(JSON.stringify(event.data));
    });
  });
  await openStandIn(page, EMBEDDED);
  const frame = formFrame(page);
  await expect(frame.getByLabel('First Name')).toBeVisible();
  const before = await page.content();

  const read = (await askShowingTab(serviceWorker, 'readPage')) as Read;
  const first = read.value.fields.find(({ label }) => label === 'First Name');
  await askShowingTab(
    serviceWorker,
    'fillField',
    { id: first?.id, fit: { kind: 'text', text: 'Linnea', sure: true } },
    { to: read.value.frame },
  );
  await page.evaluate(() => new Promise((later) => setTimeout(later, 50)));

  const heard = () =>
    (window as unknown as { heardFromAnExtension: string[] }).heardFromAnExtension;
  expect(await page.evaluate(heard)).toEqual([]);
  expect(await frame.evaluate(heard)).toEqual([]);
  expect(await page.content()).toBe(before);
  expect(await page.evaluate(findTraces)).toEqual([]);
  expect(await frame.evaluate(findTraces)).toEqual([]);
});

test('the side panel beside an employer’s page finds the form in its frame, and fills it there', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, EMBEDDED);

  // Named by the form's own page, which is the board's: the panel can't see the employer's. The
  // job, without the board's words before it or the company after it, which is over it.
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Harbour Pilot');
  await expect(
    panel.getByText('On this page\u00a0· Practice Studio', { exact: true }),
  ).toBeVisible();
  await expect(runStatus(panel)).toHaveText('Ready to fill 7 of 16 fields.');

  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
  expect(await stateIn(formFrame(job))).toMatchObject({
    first_name: 'Alex',
    last_name: 'Rivera',
    email: 'alex.rivera@example.com',
  });
  // The employer's own box is as it was: nothing of fillfree's is on that page to fill it.
  await expect(job.getByLabel('Get our news')).toHaveValue('');
});

test('the side panel reads the form an employer’s page draws in a new frame as its tab is pressed', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, EMBEDDED_TAB);
  // The form's frame is there but hidden, so it holds nothing a person can see.
  await expect(runStatus(panel)).toHaveText(/^No form on this page yet\./);
  // The person reads the role first: longer than the panel looks again by itself at a page with
  // no form, about three seconds, so only the press can bring the form.
  await job.waitForTimeout(4_000);

  // Pressed on the page, by the person: the form comes in a frame no look has read.
  await job.getByRole('tab', { name: 'Application' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to fill 7 of 16 fields.');
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Harbour Pilot');
});
