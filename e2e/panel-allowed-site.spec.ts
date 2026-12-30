import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { EMPLOYER_FORM, panelBeside, siteSaw } from './sites';
import { PRESSABLE_ICON, pressIcon } from './toolbar';

/*
 * An employer's own application form, plain HTML on the employer's own site, beside the side
 * panel (SPEC 2.7). The manifest puts fillfree's script only into the boards' pages, so the panel
 * reads nothing here until the person allows the site; once they have, the panel puts its script
 * into the page and reads the form. A test can't answer the browser's own prompt, so the build
 * the browser loads has the site already, as the person's "Allow" gives it.
 */

const SITE = new URL(EMPLOYER_FORM.origin).host;

test.use({ browserArgs: PRESSABLE_ICON });

test.describe('on a site the person allowed', () => {
  test.use({ grantedSites: [`${EMPLOYER_FORM.origin}/*`] });

  test('the side panel reads the employer’s own form, and fills it only on “Fill it”', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, EMPLOYER_FORM);

    await expect(panel.getByRole('heading', { level: 1 })).toHaveText(
      'Apply for Harbour Pilot | Careers at Practice Studio',
    );
    const run = panel.getByRole('status').filter({ hasText: /^(Ready to fill|Filled)/ });
    await expect(run).toHaveText('Ready to fill 5 of 7 fields.');
    // What goes in, before "Fill it": a row for each of the five, by the form's question.
    const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect(proposed).toHaveCount(5);
    await expect(proposed).toContainText([
      /^First name.*Alex$/,
      /^Last name.*Rivera$/,
      /^Email.*alex\.rivera@example\.com$/,
      /^Phone.*\+1 555 0100 200$/,
      /^Your CV.*alex-rivera\.pdf$/,
    ]);
    // Nothing goes in before the person says.
    await expect(job.getByLabel('First name')).toHaveValue('');
    expect((await siteSaw(job)).state).toEqual({});

    await panel.getByRole('button', { name: 'Fill it' }).click();

    await expect(run).toHaveText('Filled 5 of 7 fields. 2 left for you.');
    await expect(job.getByLabel('First name')).toHaveValue('Alex');
    await expect(job.getByLabel('Last name')).toHaveValue('Rivera');
    await expect(job.getByLabel('Email')).toHaveValue('alex.rivera@example.com');
    await expect(job.getByLabel('Phone')).not.toHaveValue('');
    expect(
      await job.getByLabel('Your CV').evaluate((cv: HTMLInputElement) => cv.files?.length),
    ).toBe(1);
    // Their own words and where they heard of it are theirs to give.
    await expect(job.getByLabel('Why do you want to pilot ships with us?')).toHaveValue('');
    await expect(job.getByLabel('How did you hear about this job?')).toHaveValue('');
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});

test.describe('where the browser lets fillfree into every site', () => {
  test.use({ grantedSites: ['https://*/*'] });

  test('the side panel asks to be allowed on this one at the icon’s press, before it reads its form', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, EMPLOYER_FORM);

    // Not looked at for a form until they press the icon on it.
    await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    await pressIcon(context, extensionId, EMPLOYER_FORM.address);
    await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await expect(job.getByLabel('First name')).toHaveValue('');
    // The browser says yes by itself, as it has let fillfree in there already.
    await panel.getByRole('button', { name: 'Allow this site' }).click();
    await expect(panel.getByText('Ready to fill 5 of 7 fields.')).toBeVisible();

    // Kept, so another panel there doesn't ask again.
    await panel.reload();
    await expect(panel.getByText('Ready to fill 5 of 7 fields.')).toBeVisible();
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});

test('the side panel asks at the icon’s press on a site fillfree comes only to read postings on', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const origin = 'https://practice-studio.bamboohr.com';
  const address = `${origin}/careers/41`;
  const { panel, job } = await panelBeside(context, extensionId, {
    ...EMPLOYER_FORM,
    ...{ origin, address },
  });

  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  await pressIcon(context, extensionId, address);
  await expect(panel.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
  await expect(job.getByLabel('First name')).toHaveValue('');
  await panel.getByRole('button', { name: 'Allow this site' }).click();
  await expect(panel.getByText('Ready to fill 5 of 7 fields.')).toBeVisible();
  expect((await siteSaw(job)).submissions).toBe(0);
});

test(`reads nothing on ${SITE} before the person allows it`, async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, EMPLOYER_FORM);

  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  await expect(job.getByLabel('First name')).toHaveValue('');
});
