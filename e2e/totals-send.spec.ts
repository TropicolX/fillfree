import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import type { BrowserContext, Page, Worker } from '@playwright/test';
import { hostBoard, madeUp } from './board-files';
import { expect, firstRunTab, test } from './fixtures';
import { storedSetting } from './onboarding-steps';
import { countsToday, readStore } from './storage';

/*
 * The anonymous daily totals sent end to end (SPEC 2.9), from two builds of this spec's own that
 * send to a stand-in given as they're built: one made as Chrome's release is, and one with the
 * build setting that keeps the totals off until the person turns them on. Every other build
 * sends nowhere, so these are made here, each in a folder of its own beside the usual build.
 */

const STAND_IN = 'https://totals.example.test/report';
const ROOT = resolve(import.meta.dirname, '..');
const DAY = 24 * 60 * 60 * 1000;
const SWITCH = 'Send anonymous totals once a day';

/** Where a build of this spec's is, by the name it's made under. */
const builtAs = (name: string) => resolve(ROOT, `.output/${name}/chrome-mv3`);

/**
 * Builds fillfree for Chrome as `name`, in `.output/<name>`, sending to the stand-in, and with
 * the totals off from install where `off`. Both are set here, over anything in this shell or an
 * env file, and so is a production build: WXT sets `NODE_ENV` to the mode where nothing has, and
 * React builds as production only for "production".
 */
async function build(name: string, off: boolean): Promise<void> {
  const script = `const { build } = await import('wxt');
    await build({ mode: '${name}', outDir: '.output/${name}' });`;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      WXT_TOTALS_ADDRESS: STAND_IN,
      WXT_TOTALS_OFF: off ? 'true' : 'false',
    },
  });
}

test.describe.configure({ mode: 'serial' });
test.use({ keepFirstRunTab: true });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  await build('e2e-totals', false);
  await build('e2e-totals-off', true);
});

/** The reports the stand-in is sent, in order. It answers as the Worker does. */
async function standIn(context: BrowserContext): Promise<unknown[]> {
  const reports: unknown[] = [];
  const cors = { 'Access-Control-Allow-Origin': '*' };
  await context.route(STAND_IN, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
      return;
    }
    reports.push(request.postDataJSON());
    await route.fulfill({ status: 204, headers: cors });
  });
  return reports;
}

/**
 * Moves the background's clock `days` on from today, and checks for a report to send there as
 * its hourly alarm does, once the alarm has gone off.
 */
async function daysLater(serviceWorker: Worker, days: number): Promise<void> {
  await serviceWorker.evaluate((shift) => {
    const scope = globalThis as unknown as { realNow?: () => number };
    scope.realNow ??= Date.now.bind(Date);
    const realNow = scope.realNow;
    Date.now = () => realNow() + shift;
    return chrome.alarms.create('totals-send', { when: realNow() + 100, periodInMinutes: 60 });
  }, days * DAY);
  // Gone off, the alarm's next time is an hour on.
  await expect
    .poll(() =>
      serviceWorker.evaluate(async () => {
        const { realNow } = globalThis as unknown as { realNow: () => number };
        const alarm = await chrome.alarms.get('totals-send');
        return (alarm?.scheduledTime ?? 0) > realNow() + 30 * 60 * 1000;
      }),
    )
    .toBe(true);
}

/**
 * Onboarding's own tab, on a fresh install, taken to the dashboard by "Skip setup". That's the Jobs
 * page, which asks for the job board: there, or its failing would be counted too.
 */
async function skipSetup(context: BrowserContext, extensionId: string): Promise<Page> {
  await hostBoard(context, { SE: madeUp(1, 'Ystad, Sweden', { countries: ['SE'] }) });
  const tab = await firstRunTab(context);
  if (tab === undefined) throw new Error('Onboarding never opened.');
  await tab.getByRole('button', { name: 'start applying', exact: true }).click();
  await expect(tab).toHaveURL(/#\/resume$/);
  await tab.getByRole('button', { name: 'Skip setup' }).click();
  await expect(tab).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
  return tab;
}

/** Back into setup at the AI step, from the dashboard's "Finish setting up". */
async function backToSetup(tab: Page, extensionId: string): Promise<void> {
  await tab.goto(`chrome-extension://${extensionId}/dashboard.html`);
  const setup = tab.getByRole('region', { name: 'Finish setting up' });
  await setup.getByRole('button', { name: 'Show the rest' }).click();
  await setup.getByRole('link', { name: 'Your AI', exact: true }).click();
  await expect(tab).toHaveURL(/#\/ai$/);
}

/** Settings' switch, pressed. */
async function flip(tab: Page, extensionId: string, on: boolean): Promise<void> {
  await tab.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const toggle = tab.getByRole('switch', { name: SWITCH });
  await expect(toggle).toBeChecked({ checked: !on });
  await tab.getByText(SWITCH).click();
  await expect(toggle).toBeChecked({ checked: on });
  // The switch shows the change as it's pressed and keeps it a moment later; leaving at once could
  // cut that short, which no person does.
  await expect.poll(() => storedSetting(tab, 'totalsOn')).toBe(on);
}

test.describe('built as Chrome’s release is', () => {
  test.use({ extensionPath: builtAs('e2e-totals') });

  test('a fresh install with setup skipped sends a report a day later, and turned off, nothing the next', async ({
    context,
    serviceWorker,
    extensionId,
  }) => {
    const reports = await standIn(context);
    const tab = await skipSetup(context, extensionId);
    await expect
      .poll(() => countsToday(tab))
      .toMatchObject({ 'setup reached: welcome': 1, 'setup reached: resume': 1 });
    // A count lands within moments of what it counts, so a second later they're all there.
    await tab.waitForTimeout(1000);
    const counted = await countsToday(tab);

    await daysLater(serviceWorker, 1);

    await expect.poll(() => reports.length).toBe(1);
    const about = await serviceWorker.evaluate(async () => ({
      version: chrome.runtime.getManifest().version,
      os: (await chrome.runtime.getPlatformInfo()).os,
    }));
    expect(reports[0]).toEqual({ ...about, browser: 'chrome', counts: counted });
    await expect.poll(() => readStore(tab, 'fillfree', 'totals')).toEqual([]);
    expect(await readStore(tab, 'fillfree', 'sentReports')).toHaveLength(1);

    // Back in setup, counted; then the switch turned off, which drops it.
    await backToSetup(tab, extensionId);
    await expect.poll(() => countsToday(tab)).toEqual({ 'setup reached: ai': 1 });
    await flip(tab, extensionId, false);
    await expect.poll(() => readStore(tab, 'fillfree', 'totals')).toEqual([]);

    await daysLater(serviceWorker, 2);
    await tab.waitForTimeout(1000);
    expect(reports).toHaveLength(1);
  });
});

test.describe('built with the setting that keeps the totals off until they’re turned on', () => {
  test.use({ extensionPath: builtAs('e2e-totals-off') });

  test('sends nothing until the switch is turned on, then what’s counted from then', async ({
    context,
    serviceWorker,
    extensionId,
  }) => {
    const reports = await standIn(context);
    const tab = await skipSetup(context, extensionId);
    await tab.waitForTimeout(1000);
    expect(await countsToday(tab)).toEqual({});

    await daysLater(serviceWorker, 1);
    await tab.waitForTimeout(1000);
    expect(reports).toEqual([]);

    await flip(tab, extensionId, true);
    await backToSetup(tab, extensionId);
    await expect.poll(() => countsToday(tab)).toEqual({ 'setup reached: ai': 1 });

    await daysLater(serviceWorker, 2);

    await expect.poll(() => reports.length).toBe(1);
    expect(reports[0]).toMatchObject({ browser: 'chrome', counts: { 'setup reached: ai': 1 } });
  });
});
