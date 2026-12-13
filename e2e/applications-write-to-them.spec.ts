import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * Writing to someone on an application, in the built dashboard: from Ama Mensah's row on its page,
 * their AI (an Anthropic key's stand-in) writes a note from the job and what drew them, logged
 * against the application, and "Open in Gmail" opens Gmail's compose window filled in, in a tab
 * of its own (Gmail's stand-in); "Copy message" puts it on the browser's own clipboard. Nothing is
 * sent, and nothing reaches a real AI or Gmail.
 */

test.use({ grantedSites: [API_SITES.anthropic] });

const JOB = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'harbourline/1',
  title: 'Harbour Pilot',
  company: 'Harbourline',
  place: 'Ystad, Sweden',
  listing: 'https://jobs.lever.co/harbourline/1',
  application: { state: 'unknown' },
  alsoOn: [],
};

const POSTING = {
  jobId: 'job-1',
  from: 'lever|harbourline/1',
  stamp: '0'.repeat(64),
  reader: 2,
  parts: [{ headings: ['What you bring'], lines: ['Tidal modelling for the night crossings'] }],
};

const PROFILE = {
  id: 'profile-for-pilotage',
  createdAt: 1,
  updatedAt: 1,
  name: 'Pilotage roles',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea@example.com',
    phone: '',
    location: { city: 'Ystad', region: '', country: 'Sweden', postalCode: '' },
  },
  headline: 'Harbour pilot',
  summary: '',
  links: [],
  experience: [
    {
      id: 'role-1',
      company: 'Harbour Ferries',
      title: 'Deck Officer',
      location: '',
      start: null,
      end: null,
      current: false,
      summary: '',
      highlights: ['Ran tidal modelling for night sailings'],
    },
  ],
  education: [],
  skills: [],
  projects: [],
  certifications: [],
  languages: [],
};

const ADDRESS = 'https://jobs.lever.co/harbourline/1/apply';

const RECORD = {
  id: 'r1',
  createdAt: 1,
  updatedAt: 1,
  address: ADDRESS,
  title: 'Harbour Pilot',
  jobId: 'job-1',
  company: 'Harbourline',
  stage: 'applied',
  moves: [],
  documents: [],
  answers: [],
  why: { drew: ['The mission', 'The pay'], line: 'I trained on their crossings.' },
  notes: '',
  steps: [],
  contacts: [
    { id: 'c1', name: 'Ama Mensah', role: 'Recruiter', email: 'ama.mensah@harbourline.example' },
  ],
};

const NOTE = {
  subject: 'Harbour Pilot role',
  words:
    'I’ve applied for the Harbour Pilot role in Ystad. I ran tidal modelling for night sailings ' +
    'at Harbour Ferries. Could you tell me how the night crossings are planned?',
};
const MESSAGE = `Hi Ama,\n\n${NOTE.words}\n\nLinnea`;

/**
 * Ama's note on the application's page, written by their AI's stand-in: before the press nothing
 * is sent. Returns the note's part and every request their AI was sent.
 */
async function written(page: Page, extensionId: string) {
  await connectAnthropic(page, extensionId);
  const sent: string[] = [];
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    sent.push(route.request().postData() ?? '');
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(NOTE) }]) });
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putRecord(page, 'fillfree', 'records', RECORD);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r1`);
  await page.reload();
  const contacts = page
    .getByRole('article', { name: 'Harbour Pilot' })
    .getByRole('region', { name: 'Contacts' });
  await contacts.getByRole('button', { name: 'Write to them' }).click();
  const note = contacts.getByRole('region', { name: 'Write to Ama Mensah' });
  await expect(note.getByText(/^Your AI writes a short note to them/u)).toBeVisible();
  expect(sent).toHaveLength(0);

  await note.getByRole('button', { name: /^Write it/u }).click();
  await expect(note.getByRole('textbox', { name: 'Message' })).toHaveValue(MESSAGE);
  return { note, sent };
}

/** What the browser's clipboard holds, read from a stand-in web page allowed to read it. */
async function clipboardOf(context: BrowserContext): Promise<string> {
  const origin = 'https://paste.example';
  await context.route(`${origin}/**`, (route: Route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Paste</title>' }),
  );
  await context.grantPermissions(['clipboard-read'], { origin });
  const reader = await context.newPage();
  await reader.goto(`${origin}/`);
  // A page reads the clipboard only while it's in front.
  await reader.bringToFront();
  const held = await reader.evaluate(() => navigator.clipboard.readText());
  await reader.close();
  return held;
}

test('their AI writes a note to someone on an application, and Gmail opens with it filled in', async ({
  page,
  context,
  extensionId,
}) => {
  const gmail: string[] = [];
  await context.route('https://mail.google.com/**', async (route: Route) => {
    gmail.push(route.request().url());
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Gmail</title>' });
  });
  const { note, sent } = await written(page, extensionId);
  await expect(note.getByRole('textbox', { name: 'Subject' })).toHaveValue('Harbour Pilot role');
  // One request, with what drew them but never the pay, and nothing of Ama's but what she does.
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('I trained on their crossings.');
  expect(sent[0]).not.toContain('pay');
  expect(sent[0]).not.toContain('Ama');
  expect(sent[0]).toContain('Recruiter');

  // Logged against the application, as every request for one is.
  await expect
    .poll(async () => {
      const keys = (await readStore(page, 'fillfree', 'usage')) as number[];
      const last = keys.at(-1);
      const entry =
        last === undefined
          ? undefined
          : ((await readStore(page, 'fillfree', 'usage', last)) as {
              task: string;
              application?: { address: string };
            });
      return [entry?.task, entry?.application?.address];
    })
    .toEqual(['write a note to someone at the company', ADDRESS]);

  const opening = context.waitForEvent('page');
  await note.getByRole('link', { name: 'Open in Gmail' }).click();
  const tab = await opening;
  await tab.waitForLoadState();
  const filled = new URL(tab.url());
  expect(filled.host).toBe('mail.google.com');
  expect(filled.searchParams.get('to')).toBe('ama.mensah@harbourline.example');
  expect(filled.searchParams.get('su')).toBe('Harbour Pilot role');
  expect(filled.searchParams.get('body')).toBe(MESSAGE);
  expect(gmail).toHaveLength(1);
  await tab.close();
  await expect(note.getByText('Nothing is sent until you send it from Gmail.')).toBeVisible();
});

test('“Copy message” puts the message on the browser’s clipboard', async ({
  page,
  context,
  extensionId,
}) => {
  test.skip(
    process.platform !== 'linux',
    'Off Linux the browser’s clipboard is the computer’s own: a run would overwrite what was copied.',
  );
  const { note } = await written(page, extensionId);

  await note.getByRole('button', { name: 'Copy message' }).click();
  await expect(page.getByText('Message copied.')).toBeVisible();
  expect(await clipboardOf(context)).toBe(MESSAGE);
});
