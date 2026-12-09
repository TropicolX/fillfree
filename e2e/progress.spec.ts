import { expect, test } from './fixtures';
import { contrast, openGallery } from './gallery';

for (const theme of ['light', 'dark'] as const) {
  test(`fit score, progress and steps say what they show, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const section = page.getByRole('region', { name: 'Progress' });

    await expect(section.getByText('82', { exact: true })).toBeVisible();
    await expect(section.getByText('Halfway there. 3 of 5 questions answered.')).toBeVisible();
    // The segments repeat the status line, so screen readers skip them.
    await expect(section.locator('[data-state]').first().locator('..')).toHaveAttribute(
      'aria-hidden',
      'true',
    );

    const steps = section.getByRole('listitem');
    await expect(steps).toHaveText([
      'Contact details, done',
      'Resume & cover letter, done',
      'Questions, now',
      'Review, to do',
    ]);
    await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step');

    const style = (locator: typeof section) =>
      locator.evaluate((element) => {
        const computed = getComputedStyle(element);
        return { color: computed.color, fill: computed.backgroundColor };
      });
    const panel = (await style(section)).fill;
    const fit = await style(section.getByText('82', { exact: true }));
    const status = await style(section.getByText('Halfway there. 3 of 5 questions answered.'));
    const upcoming = await style(steps.nth(3));
    const check = await style(steps.nth(0).locator('span[aria-hidden="true"]'));
    // A step to come shows its number in its ring, drawn there and not among its words. A done
    // step has its check and the current one its dot.
    const drawn = (step: number) =>
      steps
        .nth(step)
        .locator('span[aria-hidden="true"]')
        .evaluate((marker) => getComputedStyle(marker, '::before').content);
    expect(await drawn(3)).toBe('counter(step)');
    expect(await drawn(0)).toBe('none');
    expect(await drawn(2)).toBe('none');
    const number = await style(steps.nth(3).locator('span[aria-hidden="true"]'));
    expect(contrast(number.color, panel), 'a step’s number').toBeGreaterThanOrEqual(4.5);

    expect(contrast(fit.color, fit.fill), 'fit score').toBeGreaterThanOrEqual(4.5);
    expect(contrast(status.color, panel), 'status line').toBeGreaterThanOrEqual(4.5);
    expect(contrast(upcoming.color, panel), 'step to do').toBeGreaterThanOrEqual(4.5);
    expect(contrast(check.color, check.fill), 'done check').toBeGreaterThanOrEqual(3);
  });
}
