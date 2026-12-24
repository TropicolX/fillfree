import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { findTraces } from './page-traces';
import { withPilot } from './panel-page';
import { LINKEDIN, openStandIn, panelBeside, runStatus, siteSaw, type StandIn } from './sites';

/*
 * The stand-in for a job on linkedin.com and its Easy Apply, and fillfree there. Not measured:
 * Easy Apply is behind a sign-in, so the first tests hold the stand-in to what's public, not to a
 * page read. The rest say what fillfree does there. A gap still open is written as what should be
 * true and marked as expected to fail, so it turns into a failure to clear the day it's fixed.
 */

/** The answers as the site holds them. */
const held = async (page: Parameters<typeof siteSaw>[0]) => (await siteSaw(page)).state;

/**
 * The panel's line where a LinkedIn job's page has no fields: Easy Apply closed, or a step of it
 * with none.
 */
const NOTHING_TO_FILL =
  'Nothing to fill here. Open Easy\u00a0Apply if it’s closed, then read it here.';
const nothingToFill = (panel: Page) =>
  panel.getByRole('status').filter({ hasText: 'Nothing to fill here.' });

test.describe('the LinkedIn stand-in is shaped as public descriptions say', () => {
  test('“Easy Apply” opens the application over the job’s page, at the same address', async ({
    page,
  }) => {
    await openStandIn(page, LINKEDIN);
    const address = page.url();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Easy Apply' }).click();

    const dialog = page.getByRole('dialog', { name: 'Apply to Practice Studio' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText('Contact info');
    expect(page.url()).toBe(address);
    // The account's name and email come filled in; a list starts at "Select an option".
    await expect(dialog.getByLabel('First name')).toHaveValue('Alex');
    await expect(dialog.getByLabel('Email address')).toHaveValue('alex.rivera@example.com');
    await expect(dialog.getByLabel('Phone country code')).toHaveValue('');
  });

  test('is a run of steps in the dialog: “Next” puts each in place of the last, the bar says how far, and only the last can be sent', async ({
    page,
  }) => {
    await openStandIn(page, LINKEDIN);
    await page.getByRole('button', { name: 'Easy Apply' }).click();
    const dialog = page.getByRole('dialog');
    const bar = dialog.getByRole('progressbar');
    await expect(bar).toHaveAttribute('aria-valuenow', '0');
    await expect(dialog.getByRole('button', { name: 'Submit application' })).toBeHidden();

    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText('Resume');
    await expect(dialog.getByLabel('First name')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText('Additional questions');
    await expect(bar).toHaveAttribute('aria-valuenow', '67');
    await dialog.getByRole('button', { name: 'Review' }).click();

    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText('Review your application');
    await expect(dialog.getByRole('button', { name: 'Submit application' })).toBeVisible();
    expect((await siteSaw(page)).submissions).toBe(0);
  });
});

test.describe('fillfree on the LinkedIn stand-in', () => {
  test('from the side panel: reads nothing until the person asks, then reads and fills Easy Apply a step at a time, leaving no trace', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);

    // SPEC 2.4: on LinkedIn the person starts it, a page at a time.
    await expect(panel.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    await job.getByRole('button', { name: 'Easy Apply' }).click();
    await expect(runStatus(panel)).toHaveCount(0);
    await panel.getByRole('button', { name: 'Read Easy Apply' }).click();

    // The account filled the name and the email; the phone and its country code are the
    // profile's.
    await expect(runStatus(panel)).toHaveText('Ready to fill 2 of 5 fields.');
    // What goes in, before "Fill it", and nothing of fillfree's in the dialog until it's pressed.
    const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect(proposed).toHaveCount(2);
    await expect(proposed).toContainText([
      /^Phone country code.*United States \(\+1\)$/,
      /^Mobile phone number.*\+1 555 0100 200$/,
    ]);
    expect(await held(job)).toEqual({
      firstName: 'Alex',
      lastName: 'Rivera',
      email: 'alex.rivera@example.com',
    });
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText('Filled 2 of 5 fields. Check it before you go on.');
    expect(await held(job)).toMatchObject({
      phone: '+1 555 0100 200',
      // The phone's code, for the country "Portland, OR" is in.
      dialCode: 'United States (+1)',
    });

    // "Next" in the dialog: the panel reads the next step without another press.
    await job.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
    await expect(runStatus(panel)).toHaveText('Ready to fill 1 of 1 field.');

    // SPEC 2.6: nothing of fillfree's in the page but the field it filled, and nothing sent.
    expect(await job.evaluate(findTraces)).toEqual([]);
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('from the side panel, pressed before Easy Apply is open: says there’s nothing to fill, and to open it, with the same button', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel } = await panelBeside(context, extensionId, LINKEDIN);

    await panel.getByRole('button', { name: 'Read Easy Apply' }).click();

    await expect(nothingToFill(panel)).toHaveText(NOTHING_TO_FILL);
    await expect(panel.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Read the page again' })).toHaveCount(0);
  });

  test('from the side panel, on Easy Apply’s review step: says there’s nothing to fill, true there too', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
    await job.getByRole('button', { name: 'Easy Apply' }).click();
    await panel.getByRole('button', { name: 'Read Easy Apply' }).click();
    await expect(runStatus(panel)).toHaveText('Ready to fill 2 of 5 fields.');

    const dialog = job.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Review' }).click();
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText('Review your application');
    // Away to another tab and back: the page, asked for, is looked at again on its review step.
    const away = await context.newPage();
    await away.close();
    await job.bringToFront();

    await expect(nothingToFill(panel)).toHaveText(NOTHING_TO_FILL);
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});

/** What the page's own script, there before fillfree's, noted of its markup and its messages. */
interface Noted {
  pageNoted: { changes: () => string[]; heard: string[] };
}

/**
 * A site's own script, there before fillfree's. Once the page is parsed, it notes every change
 * to its markup: elements, attributes and text, however briefly they were there. It also hears
 * every message to its window and the events fillfree's framework sends under its ID, which a
 * site that knows the ID could wait for.
 */
function notesThePage(names: string[]): void {
  const noted: string[] = [];
  const heard: string[] = [];
  const named = (node: Node) =>
    node instanceof Element
      ? `${node.localName}${node.id === '' ? '' : `#${node.id}`}`
      : node.nodeName;
  const note = (records: MutationRecord[]) => {
    for (const { type, target, attributeName, oldValue, addedNodes, removedNodes } of records) {
      const added = [...addedNodes].map(named).join(' ');
      const removed = [...removedNodes].map(named).join(' ');
      noted.push(
        [type, named(target), attributeName ?? '', oldValue ?? '', `+${added}`, `-${removed}`].join(
          ' | ',
        ),
      );
    }
  };
  const observer = new MutationObserver(note);
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    characterData: true,
    characterDataOldValue: true,
  });
  // The page as it was sent is no change: what came before it was parsed isn't counted. fillfree's
  // script starts only after.
  document.addEventListener('readystatechange', () => {
    if (document.readyState !== 'interactive') return;
    observer.takeRecords();
    noted.length = 0;
  });
  const changes = () => {
    note(observer.takeRecords());
    return noted.splice(0);
  };
  Object.defineProperty(window, 'pageNoted', { value: { changes, heard } });
  window.addEventListener('message', (event) => {
    heard.push(`message: ${JSON.stringify(event.data)}`);
  });
  for (const name of names) {
    for (const target of [window, document]) {
      target.addEventListener(name, () => heard.push(`event: ${name}`), true);
    }
  }
}

/** The changes to the page's markup since it was last asked. */
const changes = (page: Page) =>
  page.evaluate(() => (window as unknown as Noted).pageNoted.changes());

/** The value of every field in the dialog, by its ID (a choice's by its name and value). */
const values = (page: Page) =>
  page
    .getByRole('dialog')
    .locator('input, select')
    .evaluateAll((fields) =>
      Object.fromEntries(
        fields.map((field) => {
          if (!(field instanceof HTMLInputElement))
            return [field.id, (field as HTMLSelectElement).value];
          if (field.type === 'radio')
            return [`${field.name}=${field.value}`, String(field.checked)];
          if (field.type === 'file')
            return [field.id, [...(field.files ?? [])].map(({ name }) => name).join()];
          return [field.id, field.value];
        }),
      ),
    );

/** The fields whose values differ between two reads of them. */
const changed = (before: Record<string, string>, after: Record<string, string>) =>
  Object.keys(after).filter((field) => after[field] !== before[field]);

/** The same page at an address fillfree isn't on, so nothing of fillfree's is there. */
const ELSEWHERE: StandIn = {
  origin: 'https://careers.practice-studio.example',
  file: LINKEDIN.file,
  address: 'https://careers.practice-studio.example/jobs/view/4100000000/',
};

test.describe('what LinkedIn’s page sees of fillfree', () => {
  test('nothing changes on the page but the values fillfree was asked to fill, and it sends the page no message', async ({
    context,
    page,
    extensionId,
  }) => {
    const names = [
      `${extensionId}:job-page:wxt:content-script-started`,
      `${extensionId}:job-page:wxt:locationchange`,
    ];
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');

    // The person's own moves on the page with nothing of fillfree's there: what the page's own
    // script does to its markup as Easy Apply opens, and as "Next" puts the next step in place.
    const alone = await context.newPage();
    await alone.addInitScript(notesThePage, names);
    await openStandIn(alone, ELSEWHERE);
    await alone.getByRole('button', { name: 'Easy Apply' }).click();
    await expect(alone.getByLabel('Mobile phone number')).toBeVisible();
    const opening = await changes(alone);
    await alone.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
    await expect(alone.getByLabel('Upload resume')).toBeAttached();
    const next = await changes(alone);
    await alone.close();
    // Both are changes the page makes, so there's something to tell fillfree's from.
    expect(opening).not.toEqual([]);
    expect(next).not.toEqual([]);

    // The same moves on LinkedIn with fillfree reading and filling from the side panel.
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 380, height: 800 });
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const job = await context.newPage();
    await job.addInitScript(notesThePage, names);
    await openStandIn(job, LINKEDIN);
    await job.getByRole('button', { name: 'Easy Apply' }).click();
    await expect(job.getByLabel('Mobile phone number')).toBeVisible();
    expect(await changes(job)).toEqual(opening);

    await panel.getByRole('button', { name: 'Read Easy Apply' }).click();
    await expect(runStatus(panel)).toHaveText('Ready to fill 2 of 5 fields.');
    expect(await changes(job)).toEqual([]);
    const unfilled = await values(job);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText('Filled 2 of 5 fields. Check it before you go on.');
    expect(await changes(job)).toEqual([]);
    // The two it said it would fill, and no other.
    expect(changed(unfilled, await values(job))).toEqual(['dialCode', 'phone']);

    // "Next": the panel reads the step in its place by itself, and the page changes only as it
    // does on its own.
    await job.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
    await expect(runStatus(panel)).toHaveText('Ready to fill 1 of 1 field.');
    expect(await changes(job)).toEqual(next);
    const noFile = await values(job);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText('Filled all 1 field. Check it before you go on.');
    expect(await changes(job)).toEqual([]);
    expect(changed(noFile, await values(job))).toEqual(['resumeFile']);

    // A message to the window arrives a moment after it's posted.
    await job.evaluate(() => new Promise((later) => setTimeout(later, 50)));
    expect(await job.evaluate(() => (window as unknown as Noted).pageNoted.heard)).toEqual([]);
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});

test.describe('saving the job open on the LinkedIn stand-in', () => {
  test('saves it from the side panel, shows it saved, and finds it kept after', async ({
    context,
    extensionId,
  }) => {
    const { panel } = await panelBeside(context, extensionId, LINKEDIN);

    await panel.getByRole('button', { name: 'Save this job' }).click();

    await expect(panel.getByText('Saved to your applications.')).toBeFocused();
    const saved = panel.getByRole('region', { name: 'Harbour Pilot' });
    await expect(saved).toContainText('Practice Studio · Bergen, Norway');
    await expect(saved).toContainText('€60,000 to €70,000 a year');
    const open = saved.getByRole('link', { name: 'Open it' });
    await expect(open).toHaveAttribute(
      'href',
      new RegExp(`^chrome-extension://${extensionId}/dashboard\\.html#/applications/.+`, 'u'),
    );
    const address = await open.getAttribute('href');

    await panel.getByRole('button', { name: 'Skip' }).click();
    await expect(panel.getByText('In your applications')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Save this job' })).toHaveCount(0);
    // The card is the job's, with no score, as there's no profile to measure.
    const kept = panel.getByRole('region', { name: 'Harbour Pilot' });
    await expect(kept).toContainText('Practice Studio');
    await expect(kept.getByText(/^Fit /u)).toHaveCount(0);
    // Opened again, the panel knows from the address alone.
    await panel.reload();
    await expect(panel.getByText('In your applications')).toBeVisible();

    const dashboard = await context.newPage();
    await dashboard.goto(address ?? '');
    await expect(dashboard.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
  });

  test('says how a pilot fits the job, as it’s saved and beside it after', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await withPilot(page);
    const { panel } = await panelBeside(context, extensionId, LINKEDIN);

    await panel.getByRole('button', { name: 'Save this job' }).click();
    const saved = panel.getByRole('region', { name: 'Harbour Pilot' });
    await expect(saved.getByText('Fit 85 of 100')).toBeVisible();

    await panel.getByRole('button', { name: 'Skip' }).click();
    const kept = panel.getByRole('region', { name: 'Harbour Pilot' });
    await expect(kept.getByRole('status')).toBeFocused();
    await expect(kept.getByRole('status')).toHaveText('In your applications, at Saved.');
    await expect(kept.getByText('Fit 85 of 100')).toBeVisible();
    await expect(
      panel.getByRole('region', { name: 'How you fit this job' }).getByRole('listitem').first(),
    ).toHaveText('Your roles include Deputy Harbour Pilot, its title.');
    // From what was kept of it: opened again, nothing on the page is read.
    await panel.reload();
    await expect(kept.getByText('Fit 85 of 100')).toBeVisible();
  });
});
