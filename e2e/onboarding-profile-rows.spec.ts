import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { changeAnything, giveResume, putSetting, settled, storedSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * How the rows on "check your profile" sit: a summary's label on
 * its first line and its "Edit" after its last word; on the skills row, "24 more" after the chips
 * and "Edit" last, both on the chips' middle; every small link on a row alike.
 */

const SKILLS = [
  ...['SQL', 'Python', 'Tableau', 'Excel', 'Power BI', 'R', 'pandas', 'NumPy', 'Looker', 'dbt'],
  ...['BigQuery', 'Snowflake', 'Airflow', 'Statistics', 'A/B testing', 'Forecasting', 'ETL'],
  ...['Data cleaning', 'Dashboards', 'Google Sheets', 'SPSS', 'Stata', 'Regression', 'Git'],
  ...['Clustering', 'PostgreSQL', 'MySQL', 'Jupyter', 'Metabase', 'Survey design'],
];
const SUMMARY =
  'Data analyst who turns messy sales data into weekly decisions for retail teams in three ' +
  'cities. I built the dashboards forty store managers open every Monday, cut the monthly ' +
  'report from three days to one, and trained two new analysts along the way. I work in SQL, ' +
  'Python and Tableau, and I like questions that change what a team does next.';

/** Sam Okoro's resume read, with a long summary, 30 skills and `doubts`, then the profile step. */
async function checkProfile(page: Page, extensionId: string, doubts: unknown[] = []) {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'sam-okoro.pdf');
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  const id = summary['profileId'] as string;
  const profile = (await readStore(page, 'fillfree', 'profiles', id)) as Record<string, unknown>;
  await putRecord(page, 'fillfree', 'profiles', {
    ...profile,
    summary: SUMMARY,
    skills: SKILLS.map((name, index) => ({ id: `skill-${String(index)}`, name, category: '' })),
  });
  await putSetting(page, 'resumeImport', { ...summary, unsure: doubts });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  // The rows are measured in their own fonts, which swap in once loaded, and once the panel has
  // risen in.
  await settled(page);
  return page.getByRole('region', { name: 'What fillfree read' });
}

/** How far down the page an element's middle is. */
async function middle(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('Not on the page.');
  return box.y + box.height / 2;
}

/** The middle of each line a text runs over, top to bottom. */
const lineMiddles = (locator: Locator) =>
  locator.evaluate((element) =>
    [...element.getClientRects()].map(({ top, bottom }) => (top + bottom) / 2),
  );

/** What makes a link look as it does. */
const look = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.fontSize, style.fontWeight, style.textUnderlineOffset].join(' ');
  });

test("a summary's label sits on its first line, and its Edit after its last word", async ({
  page,
  extensionId,
}) => {
  const read = await checkProfile(page, extensionId);
  const lines = await lineMiddles(read.getByText(/^Data analyst who/));
  const [first] = lines;
  const last = lines.at(-1);
  if (first === undefined || last === undefined) throw new Error('No lines.');

  expect(lines.length).toBeGreaterThan(1);
  expect(Math.abs((await middle(read.getByText('Summary', { exact: true }))) - first)).toBeLessThan(
    3,
  );
  expect(
    Math.abs((await middle(read.getByRole('button', { name: 'Edit summary' }))) - last),
  ).toBeLessThan(3);
  // Its start ends on a whole word.
  await expect(read.getByText(/^Data analyst who/)).toHaveText(/ analysts…$/);
});

test('on the skills row, "24 more" follows the chips and Edit comes last, on their middle', async ({
  page,
  extensionId,
}) => {
  const read = await checkProfile(page, extensionId);
  const skills = read.getByText('Skills · 30', { exact: true }).locator('..');
  const more = skills.getByRole('button', { name: '24 more' });
  const edit = skills.getByRole('button', { name: 'Edit skills' });

  await expect(skills.getByRole('button')).toHaveText(['24 more', 'Edit']);
  // The last chip shown: a narrower card runs them over two lines, and the links follow on.
  const chip = await middle(skills.getByText('R', { exact: true }));
  expect(Math.abs((await middle(more)) - chip)).toBeLessThan(1.5);
  expect(Math.abs((await middle(edit)) - chip)).toBeLessThan(1.5);
  // Every small link on a row looks alike: "1 more" and "Edit" on the languages row too.
  expect(await look(more)).toBe(await look(edit));
  expect(await look(read.getByRole('button', { name: '1 more' }))).toBe(
    await look(read.getByRole('button', { name: 'Edit English' })),
  );
});

test('a summary on the highlighter is marked line by line', async ({ page, extensionId }) => {
  const read = await checkProfile(page, extensionId, [
    { field: 'summary', reason: 'Your AI filled this in' },
  ]);
  const marked = read.getByText(/^Data analyst who/);

  expect((await lineMiddles(marked)).length).toBeGreaterThan(1);
  // Each line carries its own highlight: one box under the whole of it would cover parts of lines.
  expect(
    await marked.evaluate((element) => ({
      lines: getComputedStyle(element).boxDecorationBreak,
      box: getComputedStyle(element, '::before').content,
    })),
  ).toEqual({ lines: 'clone', box: 'none' });
});

test("a line's dates stay side by side in its editor, and wrap to a row of their own together", async ({
  page,
  extensionId,
}) => {
  const read = await checkProfile(page, extensionId);
  const top = async (label: string) =>
    (await page.getByLabel(label, { exact: true }).boundingBox())?.y ?? Number.NaN;

  // A degree's three names fill a row, so its dates go to the next one, together.
  await read.getByRole('button', { name: 'Edit B.Sc. Statistics, Example University' }).click();
  await expect(page.getByLabel('Degree', { exact: true })).toBeFocused();
  // Measured at rest: the editor rises in, and two boxes read a moment apart in its rise differ by
  // a sliver (673 against 672.9985, once in a full run).
  await settled(page);
  expect(await top('To')).toBe(await top('From'));
  expect(await top('From')).toBeGreaterThan(await top('School'));
  await page.keyboard.press('Escape');

  // So do a role's, under its role, company and location.
  await read.getByRole('button', { name: 'Edit Data Analyst, Bolu Stores' }).click();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await settled(page);
  expect(await top('To')).toBe(await top('From'));
  expect(await top('From')).toBeGreaterThan(await top('Location'));

  // Only a window too narrow for both parts them.
  await page.setViewportSize({ width: 320, height: 1100 });
  await expect.poll(() => top('To')).toBeGreaterThan(await top('From'));
});
