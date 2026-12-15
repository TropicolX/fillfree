import type { BrowserContext, Frame, Page } from '@playwright/test';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { test as base, expect } from './fixtures';
import { startMockOpenRouter, type MockOpenRouter } from './mock-openrouter';
import { giveResume, saveAnswers } from './onboarding-steps';
import {
  answerBoards,
  ASHBY,
  daysOn,
  EMBEDDED,
  GREENHOUSE,
  LEVER,
  LINKEDIN,
  panelBeside,
  runStatus,
  siteSaw,
  skipEvery,
  WORKDAY,
  type StandIn,
} from './sites';
import { readStore } from './storage';

/*
 * SPEC 2.3, "Code first, for everyone": on every ATS stand-in, with an AI connected (a stand-in
 * for OpenRouter that records each request), the side panel's run fills every standard field and
 * every field with a saved answer, and the AI gets no request while it runs. What's left for the
 * person is only what no profile or saved answer holds. Each runs again with AI turned off, and
 * fills and leaves the same; and on the employer's page that holds Greenhouse's form in a frame,
 * the sixth fixture.
 */

const test = base.extend<{ openRouter: MockOpenRouter }>({
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  openRouter: async ({}, use) => {
    const openRouter = await startMockOpenRouter();
    await use(openRouter);
    await openRouter.close();
  },
  browserArgs: async ({ openRouter }, use) => {
    await use(openRouter.browserArgs);
  },
});
test.use({ grantedSites: OPENROUTER_SITES });

/** Each board's answer for its stand-in's job: posted in Oslo, Norway. */
const BOARDS = {
  'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
    location: { name: 'Oslo, Norway' },
  },
  // The same job, by the board's name in the embed on the employer's page.
  'https://boards-api.greenhouse.io/v1/boards/practicestudio/jobs/4100': {
    location: { name: 'Oslo, Norway' },
  },
  'https://api.lever.co/v0/postings/practice-studio/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e': {
    categories: { location: 'Oslo, Norway' },
  },
  'https://api.ashbyhq.com/posting-api/job-board/practice-studio': {
    jobs: [
      {
        id: '9e1f2a3b-4c5d-4e6f-8a7b-0c1d2e3f4a5b',
        location: 'Oslo',
        address: { postalAddress: { addressCountry: 'Norway' } },
      },
    ],
  },
};

/**
 * Alex Rivera's resume read, OpenRouter connected in onboarding as a person connects it, or with
 * `ai` false "Go on without AI", and an answer saved for every "answer once" question: they can
 * work in Norway and need sponsorship anywhere else, start in two weeks, and answer the voluntary
 * questions. Ends once the AI is done reading the resume, where there is one.
 */
async function everythingSaved(
  page: Page,
  extensionId: string,
  openRouter: MockOpenRouter,
  ai: boolean,
) {
  // Chrome's built-in AI can't run here, so its card is the same in every run.
  await page.addInitScript(() => {
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('unavailable'),
        create: () => Promise.reject(new DOMException('Not in this test', 'NotSupportedError')),
      },
    });
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();
  const card = page.getByRole('group', { name: 'Free AI with OpenRouter' });
  if (ai) {
    await card.getByRole('button', { name: 'Connect OpenRouter' }).click();
    await expect(card).toContainText('Connected using its free models');
  } else {
    await page.getByRole('button', { name: 'Go on without AI' }).click();
    // Read by code alone, the resume leaves nothing to check.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  }
  await saveAnswers(
    page,
    ['NO'],
    [
      { topic: 'work', country: 'NO', choice: 'yes' },
      { topic: 'elsewhere', choice: 'sponsor' },
      { topic: 'moving', choice: 'yes' },
      { topic: 'start', choice: 'two-weeks', date: null },
      { topic: 'salary', choice: 'per-job', range: null },
      { topic: 'gender', choice: 'woman' },
      { topic: 'ethnicity', choice: 'not-say' },
      { topic: 'disability', choice: 'not-say' },
      { topic: 'veteran', choice: 'no' },
    ],
  );
  if (!ai) {
    expect(openRouter.seen.fillRequests).toHaveLength(0);
    return;
  }
  // The AI is there: it read the resume once it was connected, and is done with it, so any
  // request after this is the run's.
  await expect(
    page.locator('p:not([role="status"])', { hasText: 'Your AI read your resume.' }),
  ).toBeVisible();
  expect(openRouter.seen.fillRequests).toHaveLength(1);
}

/** The panel beside the stand-in, its boards answering, ready to fill. */
async function besideReady(
  context: Parameters<typeof answerBoards>[0],
  extensionId: string,
  site: StandIn,
) {
  await answerBoards(context, BOARDS);
  return panelBeside(context, extensionId, site);
}

/** Today's counts of fills on a site, as fillfree's database holds them (SPEC 2.9). */
async function fillsOn(page: Page, site: string) {
  const [day] = ((await readStore(page, 'fillfree', 'totals')) as string[] | undefined) ?? [];
  const { counts } =
    day === undefined
      ? { counts: {} }
      : ((await readStore(page, 'fillfree', 'totals', day)) as { counts: Record<string, number> });
  const named = (name: string) => counts[`${name}: ${site}`] ?? 0;
  return {
    started: named('fills started'),
    finished: named('fills finished'),
    filled: named('fields filled'),
    left: named('fields left'),
  };
}

/**
 * Presses "Fill it" and waits for the run to end. The day's totals count it on its site, with the
 * fields the panel says it filled and left for the person.
 */
async function fillIt(panel: Page, page: Page, site: string) {
  const before = await fillsOn(page, site);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const said = (await runStatus(panel).textContent()) ?? '';
  const words = /^Filled (?:all (\d+)|(\d+) of \d+) fields?\. (?:(\d+) for you|Check it)/u.exec(
    said,
  );
  if (words === null) throw new Error(`The run ended as "${said}".`);
  const [, all, some, yours] = words;
  await expect
    .poll(() => fillsOn(page, site))
    .toEqual({
      started: before.started + 1,
      finished: before.finished + 1,
      filled: before.filled + Number(all ?? some),
      left: before.left + Number(yours ?? 0),
    });
}

/** What's left for the person, each by its question, once every card is skipped. */
async function leftFor(panel: Page): Promise<string[]> {
  await skipEvery(panel);
  return panel
    .getByRole('region', { name: 'Still to do on the page' })
    .getByRole('listitem')
    .allTextContents();
}

/** The answers as the site holds them. */
const held = async (form: Page | Frame) => (await siteSaw(form)).state;

/** One run of a test: what it's given, and whether the person has an AI connected. */
interface Run {
  context: BrowserContext;
  page: Page;
  extensionId: string;
  openRouter: MockOpenRouter;
  ai: boolean;
}

/**
 * A test run both ways: with an AI connected, which is asked nothing, and with AI
 * turned off, where there's none to ask. Each fills the same, and leaves the same to the person.
 * Playwright sets up only the fixtures a test names, so they're named here. A `gap` fillfree
 * still has there is written as an expected failure until it's fixed.
 */
function bothWays(name: string, body: (run: Run) => Promise<void>, gap?: string) {
  for (const ai of [true, false]) {
    const way = ai ? 'and the AI is asked nothing' : 'with AI turned off';
    test(`${name}, ${way}`, async ({ context, page, extensionId, openRouter }) => {
      test.fail(gap !== undefined, gap);
      await body({ context, page, extensionId, openRouter, ai });
    });
  }
}

const PERSON = {
  first: 'Alex',
  last: 'Rivera',
  email: 'alex.rivera@example.com',
  phone: '+1 555 0100 200',
  linkedin: 'linkedin.com/in/alex-rivera-example',
};

/**
 * Greenhouse's form filled on its board's own page, or in a frame on the employer's (`EMBEDDED`),
 * the form read where it is.
 */
async function greenhouseFilled(
  { context, page, extensionId, openRouter, ai }: Run,
  site: StandIn,
): Promise<void> {
  await everythingSaved(page, extensionId, openRouter, ai);
  const before = openRouter.seen.chats.length;
  const { panel, job } = await besideReady(context, extensionId, site);
  const form =
    job.frames().find((frame) => frame.url().startsWith(GREENHOUSE.origin)) ?? job.mainFrame();

  await fillIt(panel, page, 'Greenhouse');

  expect(await held(form)).toMatchObject({
    first_name: PERSON.first,
    last_name: PERSON.last,
    email: PERSON.email,
    phone: PERSON.phone,
    question_4101: PERSON.linkedin,
    // The right to work and sponsorship, for Norway, where the board says the job is.
    question_4102: 'Yes',
    question_4103: 'No',
    gender: 'Female',
    hispanic_ethnicity: 'Decline To Self Identify',
    veteran_status: 'I am not a protected veteran',
    disability_status: 'I do not want to answer',
    // The country "Portland, OR" is in, with a +1 phone.
    country: 'United States',
  });
  expect(
    await form
      .locator('#resume')
      .evaluate((input: HTMLInputElement) => [...(input.files ?? [])].map(({ name }) => name)),
  ).toEqual(['alex-rivera.pdf']);
  // Left: what no profile or saved answer holds.
  expect(await leftFor(panel)).toEqual([
    'Cover LetterA file to attach.',
    'How did you hear about this job?Yours to answer.',
    'What draws you to working on the water?Yours to answer.',
  ]);
  expect(openRouter.seen.chats).toHaveLength(before);
  expect((await siteSaw(form)).submissions).toBe(0);
}

bothWays('Greenhouse: code fills every standard field and saved answer', (run) =>
  greenhouseFilled(run, GREENHOUSE),
);

bothWays(
  'An employer’s page with Greenhouse’s form in a frame: code fills every standard field and saved answer',
  (run) => greenhouseFilled(run, EMBEDDED),
);

async function leverFilled({ context, page, extensionId, openRouter, ai }: Run): Promise<void> {
  await everythingSaved(page, extensionId, openRouter, ai);
  const before = openRouter.seen.chats.length;
  const { panel, job } = await besideReady(context, extensionId, LEVER);

  await fillIt(panel, page, 'Lever');

  const card = 'cards[7a1c2e4b-0d3f-4a5b-8c6d-9e0f1a2b3c4d]';
  // The site reads the resume itself and writes the name, the email and the phone as it reads
  // them; the profile's go in over those.
  await expect(job.getByText('Resume read.')).toBeVisible();
  expect(await held(job)).toMatchObject({
    resume: 'alex-rivera.pdf',
    name: `${PERSON.first} ${PERSON.last}`,
    email: PERSON.email,
    phone: PERSON.phone,
    location: 'Portland, OR, USA',
    org: 'Parcel',
    'urls[LinkedIn]': PERSON.linkedin,
    [`${card}[field0]`]: 'Yes',
    [`${card}[field1]`]: 'No',
    [`${card}[field2]`]: 'In two weeks',
  });
  expect(await leftFor(panel)).toEqual([
    'GitHub URLNot in your profile.',
    'Portfolio URLNot in your profile.',
    'Which languages do you work in?Yours to answer.',
    'How did you hear about this job?Yours to answer.',
    'What draws you to working on the water?Yours to answer.',
    'Additional informationYours to answer.',
  ]);
  expect(openRouter.seen.chats).toHaveLength(before);
  expect((await siteSaw(job)).submissions).toBe(0);
}

bothWays('Lever: code fills every standard field and saved answer', leverFilled);

async function ashbyFilled({ context, page, extensionId, openRouter, ai }: Run): Promise<void> {
  await everythingSaved(page, extensionId, openRouter, ai);
  const before = openRouter.seen.chats.length;
  const { panel, job } = await besideReady(context, extensionId, ASHBY);

  await fillIt(panel, page, 'Ashby');

  expect(await held(job)).toMatchObject({
    _systemfield_name: `${PERSON.first} ${PERSON.last}`,
    _systemfield_email: PERSON.email,
    _systemfield_resume: 'alex-rivera.pdf',
    '0b6f2c1d-7a3e-4c59-9d18-5e4a3b2c1d0f': PERSON.linkedin,
    '1c7a3d2e-8b4f-4d6a-ae29-6f5b4c3d2e1a': 'Parcel',
    // Sponsorship in the United Kingdom: anywhere but Norway, they'd need it.
    '3e9c5f4a-ad6b-4f8c-8a4b-8b7d6e5f4a3c': 'yes',
    // The start, a day in the date picker: two weeks on.
    start: await daysOn(job, 14),
    '8deb0e9f-fcba-4edb-df9a-daccbd0e9f8b_2': 'Woman',
    // "Which country will you work from?", a typeahead the site keeps as `country`: the one
    // "Portland, OR" is in.
    country: 'United States',
  });
  // Left: what no profile or saved answer holds.
  expect(await leftFor(panel)).toEqual([
    'Have you worked on the water before?Yours to answer.',
    'What draws you to working on the water?Yours to answer.',
    'Anything else we should know?Yours to answer.',
    'Which languages do you work in?Yours to answer.',
    // A consent is ticked only at the person's press.
    "I understand the information I submit will be used as Practice Studio's applicant privacy notice says.Yours to answer.",
  ]);
  expect(openRouter.seen.chats).toHaveLength(before);
  expect((await siteSaw(job)).submissions).toBe(0);
}

bothWays('Ashby: code fills every standard field and saved answer', ashbyFilled);

async function workdayFilled({ context, page, extensionId, openRouter, ai }: Run): Promise<void> {
  await everythingSaved(page, extensionId, openRouter, ai);
  const before = openRouter.seen.chats.length;
  const { panel, job } = await besideReady(context, extensionId, WORKDAY);
  const status = runStatus(panel);
  const next = async (ready: string) => {
    await job.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(status).toHaveText(ready);
  };

  // My Information. The site chose the country itself, the job's. No job on the resume is at
  // Practice Studio, so they've not worked there before.
  await expect(status).toHaveText('Ready to fill 6 of 10 fields.');
  await fillIt(panel, page, 'Workday');
  expect(await held(job)).toMatchObject({
    previousWorker: 'No',
    firstName: PERSON.first,
    lastName: PERSON.last,
    city: 'Portland',
    email: PERSON.email,
    phoneNumber: PERSON.phone,
  });
  expect(await leftFor(panel)).toEqual([
    'Address Line 1Not in your profile.',
    'Postal CodeNot in your profile.',
    'Phone Device TypeYours to answer.',
  ]);

  // My Experience: the work history and the education, each added with the form's own "Add".
  await next('Ready to fill 1 of 1 field, and add 2 jobs and a school.');
  await fillIt(panel, page, 'Workday');
  expect(await held(job)).toMatchObject({
    resume: 'alex-rivera.pdf',
    'jobTitle-1': 'Senior Product Designer',
    'company-1': 'Parcel',
    'jobFrom-1': '01/2021',
    'jobTitle-2': 'Product Designer',
    'company-2': 'Tessel',
    'jobFrom-2': '01/2017',
    'jobTo-2': '01/2021',
    'school-1': 'Example State University',
    'degree-1': "Bachelor's",
    'fieldOfStudy-1': 'Design',
    // The job the profile has no end for is the current one; the other's box stays unticked.
    'currentJob-1': 'Yes',
  });
  expect((await held(job))['currentJob-2']).toBeUndefined();
  expect(await leftFor(panel)).toEqual([
    'LocationNot in your profile.',
    'LocationNot in your profile.',
  ]);

  // Application Questions: the right to work and sponsorship, both in Norway.
  await next('Ready to fill 2 of 3 fields.');
  await fillIt(panel, page, 'Workday');
  expect(await held(job)).toMatchObject({ authorized: 'Yes', sponsorship: 'No' });
  expect(await leftFor(panel)).toEqual(['What draws you to working on the water?Yours to answer.']);

  // Voluntary Disclosures.
  await next('Ready to fill 2 of 3 fields.');
  await fillIt(panel, page, 'Workday');
  expect(await held(job)).toMatchObject({ gender: 'Woman', veteran: 'I am not a veteran' });
  expect(await leftFor(panel)).toEqual([
    "I have read and agree to Practice Studio's privacy noticeYours to answer.",
  ]);

  expect(openRouter.seen.chats).toHaveLength(before);
  expect((await siteSaw(job)).submissions).toBe(0);
}

bothWays(
  'Workday: code fills every standard field and saved answer, a step at a time',
  workdayFilled,
);

async function linkedInFilled({ context, page, extensionId, openRouter, ai }: Run): Promise<void> {
  await everythingSaved(page, extensionId, openRouter, ai);
  const before = openRouter.seen.chats.length;
  const { panel, job } = await besideReady(context, extensionId, LINKEDIN);
  const status = runStatus(panel);
  const next = async (button: string, ready: string) => {
    await job.getByRole('dialog').getByRole('button', { name: button }).click();
    await expect(status).toHaveText(ready);
  };
  await job.getByRole('button', { name: 'Easy Apply' }).click();
  await panel.getByRole('button', { name: 'Read this form' }).click();

  // Contact info: the account filled the name and the email.
  await expect(status).toHaveText('Ready to fill 2 of 5 fields.');
  await fillIt(panel, page, 'LinkedIn');
  // The phone's country code is the one its number writes, for the country "Portland, OR" is in.
  expect(await held(job)).toMatchObject({ phone: PERSON.phone, dialCode: 'United States (+1)' });
  // Nothing on this step is left for the person.
  await expect(status).toHaveText('Filled 2 of 5 fields. Check it before you go on.');

  await next('Next', 'Ready to fill 1 of 1 field.');
  await fillIt(panel, page, 'LinkedIn');
  expect(await held(job)).toMatchObject({ resumeFile: 'alex-rivera.pdf' });

  // Additional questions: the right to work in Norway, and sponsorship there.
  await next('Next', 'Ready to fill 2 of 3 fields.');
  await fillIt(panel, page, 'LinkedIn');
  expect(await held(job)).toMatchObject({ authorized: 'Yes', sponsorship: 'No' });
  expect(await leftFor(panel)).toEqual([
    'How many years of work experience do you have at sea?Yours to answer.',
  ]);

  expect(openRouter.seen.chats).toHaveLength(before);
  expect((await siteSaw(job)).submissions).toBe(0);
}

bothWays(
  'LinkedIn: once asked, code fills every standard field and saved answer, a step at a time',
  linkedInFilled,
);
