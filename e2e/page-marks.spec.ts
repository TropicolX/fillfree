import { join } from 'node:path';
import type { Page, Worker } from '@playwright/test';
import { expect, test } from './fixtures';
import { findTraces } from './page-traces';
import {
  ASHBY,
  askPage,
  GREENHOUSE,
  LEVER,
  LINKEDIN,
  openStandIn,
  WORKDAY,
  type StandIn,
} from './sites';

/*
 * The fields a run leaves for the person, marked on the page in fillfree's own layer (SPEC 4.7),
 * asked for over the line fillfree holds to the tab, as the panel does. The page
 * itself sees one bare div while they're marked, and nothing once they're not (SPEC 2.6).
 */

/** Where the pictures go: a folder of their own, or the galleries' (see `pnpm gallery`). */
const GALLERY = process.env['GALLERY_DIR'];
const SCREENSHOTS =
  process.env['MARKS_SCREENSHOTS'] ?? (GALLERY === undefined ? undefined : join(GALLERY, 'page'));

/** The page as fillfree's script reads it: its frame's name and its fields. */
async function read(worker: Worker, site: StandIn) {
  const reply = (await askPage(worker, site, 'readPage')) as {
    value: { frame: string; fields: { id: string; label: string }[] };
  };
  return reply.value;
}

/** Opens fillfree's line to the stand-in's tab, as the panel does, and keeps it in the worker. */
async function holdLine(worker: Worker, site: StandIn) {
  await worker.evaluate(async (pattern) => {
    const [tab] = await chrome.tabs.query({ url: pattern });
    if (tab?.id === undefined) throw new Error('No tab.');
    const line = chrome.tabs.connect(tab.id, { name: 'fillfree-marks' });
    Object.assign(globalThis, { marksLine: line });
  }, `${site.origin}/*`);
}

/** What the agent is acting on, as the line names it. */
interface Acting {
  id: string;
  doing: 'filling' | 'pressing';
}

/** Asks for marks over the line held, in one frame, and the agent's, if it's acting. */
const ringOverLine = (worker: Worker, frame: string, ids: string[], acting?: Acting) =>
  worker.evaluate(
    (asked) => {
      (globalThis as unknown as { marksLine: chrome.runtime.Port }).marksLine.postMessage(asked);
    },
    { frame, ids, ...(acting === undefined ? {} : { acting }) },
  );

/** Lets go of the line, as a panel shutting does. */
const letGo = (worker: Worker) =>
  worker.evaluate(() => {
    (globalThis as unknown as { marksLine: chrome.runtime.Port }).marksLine.disconnect();
  });

const bodyOf = (page: Page) => page.evaluate(() => document.body.innerHTML);

test('rings the fields named over fillfree’s line, in one bare div, and takes it all off when the line goes', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);
  // Scrolled first: the page answers a scroll in its own way, which isn't fillfree's doing.
  await page.getByText('How did you hear about this job?').scrollIntoViewIfNeeded();
  const before = await bodyOf(page);
  const { frame, fields } = await read(serviceWorker, GREENHOUSE);
  const idOf = (label: string) => fields.find((field) => field.label === label)?.id ?? '';
  await holdLine(serviceWorker, GREENHOUSE);

  await ringOverLine(serviceWorker, frame, [
    idOf('Cover Letter'),
    idOf('How did you hear about this job?'),
  ]);

  // One bare div at the end of the page, its closed root out of the page's reach.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.body.lastElementChild;
        return [host?.tagName, host?.attributes.length, host?.childNodes.length, host?.shadowRoot];
      }),
    )
    .toEqual(['DIV', 0, 0, null]);
  expect(await page.evaluate(findTraces)).toEqual([]);

  await letGo(serviceWorker);

  await expect.poll(() => bodyOf(page)).toBe(before);
});

test('rings nothing for another frame’s fields, or with no fields named', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);
  await page.getByText('How did you hear about this job?').scrollIntoViewIfNeeded();
  const before = await bodyOf(page);
  const { frame, fields } = await read(serviceWorker, GREENHOUSE);
  await holdLine(serviceWorker, GREENHOUSE);

  // Element IDs are each frame's own, so a frame named otherwise is no business of this one.
  await ringOverLine(serviceWorker, 'another-frame', [fields[0]?.id ?? '']);
  await ringOverLine(serviceWorker, frame, [fields[0]?.id ?? '']);
  await expect.poll(() => bodyOf(page)).not.toBe(before);
  await ringOverLine(serviceWorker, frame, []);

  await expect.poll(() => bodyOf(page)).toBe(before);
  await letGo(serviceWorker);
});

test('keeps the rings while any of fillfree’s lines is open, as when a panel opens again', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);
  await page.getByText('How did you hear about this job?').scrollIntoViewIfNeeded();
  const before = await bodyOf(page);
  const { frame, fields } = await read(serviceWorker, GREENHOUSE);
  await holdLine(serviceWorker, GREENHOUSE);
  // The first line, kept aside, then a second held as a panel opened again holds it.
  await serviceWorker.evaluate(() => {
    Object.assign(globalThis, {
      firstLine: (globalThis as unknown as { marksLine: unknown }).marksLine,
    });
  });
  await holdLine(serviceWorker, GREENHOUSE);
  await ringOverLine(serviceWorker, frame, [fields[0]?.id ?? '']);
  await expect.poll(() => bodyOf(page)).not.toBe(before);
  const ringed = await bodyOf(page);

  await serviceWorker.evaluate(() => {
    (globalThis as unknown as { firstLine: chrome.runtime.Port }).firstLine.disconnect();
  });
  await page.waitForTimeout(300);

  expect(await bodyOf(page)).toBe(ringed);
  await letGo(serviceWorker);
  await expect.poll(() => bodyOf(page)).toBe(before);
});

test('rings what the agent is acting on over the line, beside the person’s, and takes it off with the line', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);
  await page.getByText('How did you hear about this job?').scrollIntoViewIfNeeded();
  const before = await bodyOf(page);
  const { frame, fields } = await read(serviceWorker, GREENHOUSE);
  const idOf = (label: string) => fields.find((field) => field.label === label)?.id ?? '';
  await holdLine(serviceWorker, GREENHOUSE);

  await ringOverLine(serviceWorker, frame, [idOf('Cover Letter')], {
    id: idOf('How did you hear about this job?'),
    doing: 'filling',
  });

  // One bare div, as for the person's rings alone: nothing of the agent's on the page itself.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.body.lastElementChild;
        return [host?.tagName, host?.attributes.length, host?.childNodes.length];
      }),
    )
    .toEqual(['DIV', 0, 0]);
  expect(await page.evaluate(findTraces)).toEqual([]);
  // Nothing acted on and nothing to mark takes it all off, as letting go of the line does.
  await ringOverLine(serviceWorker, frame, []);
  await expect.poll(() => bodyOf(page)).toBe(before);
  await ringOverLine(serviceWorker, frame, [], { id: idOf('Cover Letter'), doing: 'filling' });
  await expect.poll(() => bodyOf(page)).not.toBe(before);
  await letGo(serviceWorker);
  await expect.poll(() => bodyOf(page)).toBe(before);
});

// For looking at, when asked for: the agent's ring and tag on a field, beside a person's ring, on
// the Greenhouse stand-in as it is and on it darkened.
for (const dark of [false, true]) {
  test(`a picture of the agent acting on greenhouse${dark ? ', on a dark page' : ''}`, async ({
    page,
    serviceWorker,
  }) => {
    test.skip(
      SCREENSHOTS === undefined,
      'Only when GALLERY_DIR or MARKS_SCREENSHOTS names a folder.',
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await openStandIn(page, GREENHOUSE);
    if (dark) {
      await page.addStyleTag({
        content:
          'body, form, .field, div { background: #15161f !important; color: #e8e9f2 !important; }',
      });
    }
    const { frame, fields } = await read(serviceWorker, GREENHOUSE);
    const idOf = (label: string) => fields.find((field) => field.label === label)?.id ?? '';
    await page.getByLabel('Email').scrollIntoViewIfNeeded();
    await holdLine(serviceWorker, GREENHOUSE);
    await ringOverLine(serviceWorker, frame, [idOf('Phone')], {
      id: idOf('Email'),
      doing: 'filling',
    });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${String(SCREENSHOTS)}/acting-greenhouse${dark ? '-dark' : ''}.png`,
    });
    await letGo(serviceWorker);
  });
}

// For looking at, when asked for: every field of each stand-in ringed, so each kind of control
// is seen ringed. A screenshot changes a stand-in's page itself, so these are kept apart from the
// tests above, which check the page is exactly as it was.
for (const [name, site] of [
  ['greenhouse', GREENHOUSE],
  ['lever', LEVER],
  ['ashby', ASHBY],
  ['workday', WORKDAY],
] as const) {
  test(`a picture of every field ringed on ${name}`, async ({ page, serviceWorker }) => {
    test.skip(
      SCREENSHOTS === undefined,
      'Only when GALLERY_DIR or MARKS_SCREENSHOTS names a folder.',
    );
    await page.setViewportSize({ width: 1280, height: 2400 });
    await openStandIn(page, site);
    const { frame, fields } = await read(serviceWorker, site);
    await holdLine(serviceWorker, site);
    await ringOverLine(
      serviceWorker,
      frame,
      fields.map((field) => field.id),
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${String(SCREENSHOTS)}/marks-${name}.png`, fullPage: true });
    await letGo(serviceWorker);
  });
}

test('rings nothing on LinkedIn', async ({ page, serviceWorker }) => {
  await openStandIn(page, LINKEDIN);
  await page.getByRole('button', { name: 'Easy Apply' }).click();
  const before = await bodyOf(page);
  const { frame, fields } = await read(serviceWorker, LINKEDIN);
  await holdLine(serviceWorker, LINKEDIN);

  await ringOverLine(
    serviceWorker,
    frame,
    fields.map((field) => field.id),
  );
  await page.waitForTimeout(300);

  expect(await bodyOf(page)).toBe(before);
  await letGo(serviceWorker);
});
