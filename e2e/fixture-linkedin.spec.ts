import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { findTraces } from './page-traces';
import { LINKEDIN, openStandIn, panelBeside, runStatus, siteSaw } from './sites';

/*
 * The stand-in for a job on linkedin.com and its Easy Apply, and fillfree there. Not measured:
 * Easy Apply is behind a sign-in, so the first tests hold the stand-in to what's public, not to a
 * page read. The rest say what fillfree does there. A gap still open is written as what should be
 * true and marked as expected to fail, so it turns into a failure to clear the day it's fixed.
 */

/** The answers as the site holds them. */
const held = async (page: Parameters<typeof siteSaw>[0]) => (await siteSaw(page)).state;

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
    await expect(panel.getByRole('button', { name: 'Read this form' })).toBeVisible();
    await job.getByRole('button', { name: 'Easy Apply' }).click();
    await expect(runStatus(panel)).toHaveCount(0);
    await panel.getByRole('button', { name: 'Read this form' }).click();

    // The account filled the name and the email; the phone and its country code are the
    // profile's.
    await expect(runStatus(panel)).toHaveText('Ready to fill 2 of 5 fields.');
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

    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(panel.getByText('In your applications')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Save this job' })).toHaveCount(0);
    // Opened again, the panel knows from the address alone.
    await panel.reload();
    await expect(panel.getByText('In your applications')).toBeVisible();

    const dashboard = await context.newPage();
    await dashboard.goto(address ?? '');
    await expect(dashboard.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
  });
});
