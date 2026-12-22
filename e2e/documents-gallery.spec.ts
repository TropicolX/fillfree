import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { TEMPLATE_IDS } from '../src/documents/template-ids';
import { SCHEMES } from './accessibility';
import { expect, test } from './fixtures';
import { giveResume, putSetting, settled } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * The documents' gallery (SPEC 5, "Every screen and key state, including the resume and
 * cover-letter templates, is screenshotted"): the resume's page and a job's cover letter's page,
 * empty and written, at 1280 and 1920 wide; and the sheet itself in each of the ten templates,
 * the resume's and the letter's, in light and dark. It runs only when asked, with somewhere to
 * put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/documents-gallery.spec.ts
 *
 * or with every other gallery, built first: `GALLERY_DIR=<folder> pnpm gallery`.
 */

const OUT = process.env['GALLERY_DIR'];
const WIDTHS = [1280, 1920] as const;

test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');

const JOB = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'practice-studio/1',
  title: 'Product Designer',
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: 'https://jobs.lever.co/practice-studio/1',
  application: { state: 'unknown' },
  alsoOn: [],
};

const POSTING = {
  jobId: 'job-1',
  from: 'lever|practice-studio/1',
  stamp: '0'.repeat(64),
  reader: 2,
  parts: [{ headings: ['What you bring'], lines: ['Design for the ferry booking flow'] }],
};

/** A letter's body, its paragraphs as a person might write them. */
const LETTER = [
  'I’m applying for the Product Designer role at Practice Studio. For four years at Parcel I ' +
    'have led the checkout’s design, and the booking flow you describe is the kind of work I do best.',
  'At Parcel I redesigned checkout with the engineers who build it, and completed orders rose ' +
    'by 18%. I also built the design system the web and app teams now share.',
  'I’d like to bring that to the ferry booking flow. I’d be glad to talk about it.',
];

/** A template's name on the page, from its id: "plain" is "Plain". */
const named = (id: string) => `${id.charAt(0).toUpperCase()}${id.slice(1)}`;

/** The sheet as it prints, page 1. */
const sheet = (page: Page) => page.getByRole('group', { name: /^Page 1 of \d+$/u });

for (const scheme of SCHEMES) {
  test(`the documents' gallery, ${scheme}`, async ({ page, extensionId }) => {
    test.setTimeout(300_000);
    const folder = join(OUT ?? '', 'documents', scheme);
    await mkdir(folder, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });

    /** The whole page at each width, the pointer out of the way. */
    const shoot = async (name: string) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.mouse.move(width - 4, 896);
        await settled(page);
        await page.screenshot({
          path: join(folder, `${name}-${String(width)}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    };
    /** The sheet alone. */
    const shootSheet = async (name: string) => {
      await settled(page);
      await sheet(page).screenshot({ path: join(folder, `${name}.png`), animations: 'disabled' });
    };

    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await putRecord(page, 'fillfree', 'jobs', JOB);
    await putRecord(page, 'fillfree', 'postings', POSTING);

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);
    await page.reload();
    // The page's head says how many pages it runs to, and the template it's set in.
    await expect(page.getByText(/^\d+ pages? to send\.$/u)).toBeVisible();
    await shoot('resume');
    // Every template, from "Show all", which stays open as each is chosen: at 1280 two rows of
    // the column's cards show.
    await page
      .getByRole('button', { name: `Show all ${String(TEMPLATE_IDS.length)} templates` })
      .click();
    for (const id of TEMPLATE_IDS) {
      await page.getByRole('radiogroup', { name: 'Template' }).getByText(named(id)).click();
      await expect(
        page.getByText(new RegExp(`^Your profile as a resume, in ${named(id)} on `, 'u')),
      ).toBeVisible();
      await shootSheet(`resume-${id}`);
    }

    await putSetting(page, 'resumeTemplate', 'plain');
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Paragraph 1' })).toBeVisible();
    await shoot('letter-empty');
    // Their own letter is one box, its paragraphs apart by a blank line.
    await page.getByRole('textbox', { name: 'Paragraph 1' }).fill(LETTER.join('\n\n'));
    await expect(sheet(page)).toContainText('completed orders rose');
    await shoot('letter');
    // Kept before the page is opened again for each template.
    await expect
      .poll(async () => {
        const [key] = ((await readStore(page, 'fillfree', 'letters')) ?? []) as string[];
        if (key === undefined) return '';
        return JSON.stringify(await readStore(page, 'fillfree', 'letters', key));
      })
      .toContain('completed orders rose');
    for (const id of TEMPLATE_IDS) {
      await putSetting(page, 'resumeTemplate', id);
      await page.reload();
      await expect(page.getByText(new RegExp(`^${named(id)}\u00a0· `, 'u'))).toBeVisible();
      await expect(sheet(page)).toContainText('completed orders rose');
      await shootSheet(`letter-${id}`);
    }
  });
}
