import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume, MORE_ABOUT_YOU as MORE, storedSetting } from './onboarding-steps';
import { findTraces } from './page-traces';
import {
  attachTo,
  cardIn as card,
  chooseIn,
  GREENHOUSE,
  openStandIn,
  panelBeside,
  readChoices,
  readFields,
  runStatus,
  siteSaw,
  skipEvery,
  typeInto,
} from './sites';
import { putRecord, readStore } from './storage';

/*
 * The stand-in for a Greenhouse application page, and fillfree on it. The first tests hold the
 * stand-in to the real page, so the engine is built against that and not against an easier page.
 * The rest say what fillfree does there. A gap still open is written as what should be true and
 * marked as expected to fail, so it turns into a failure to clear the day it's fixed; there's none
 * at present.
 */

const LETTER_FILE = 'Alex Rivera, cover letter, Practice Studio.pdf';

/**
 * A cover letter kept for the stand-in's job and the resume's profile, of `paragraphs`: the job
 * known at the page's address through its application's record, as saving it from the panel
 * leaves it, and its posting as it was when the letter was written.
 */
async function keepLetter(page: Page, paragraphs: readonly string[]): Promise<void> {
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const profile = (await readStore(page, 'fillfree', 'profiles', profileId)) as {
    updatedAt: number;
  };
  const stamp = '0'.repeat(64);
  await putRecord(page, 'fillfree', 'records', {
    id: 'r1',
    createdAt: 1,
    updatedAt: 1,
    address: GREENHOUSE.address,
    title: 'Harbour Pilot',
    jobId: 'job-1',
    company: 'Practice Studio',
    stage: 'saved',
    moves: [],
    documents: [],
    answers: [],
    notes: '',
    steps: [],
    contacts: [],
  });
  await putRecord(page, 'fillfree', 'postings', {
    jobId: 'job-1',
    from: 'greenhouse|practice-studio/4100',
    stamp,
    reader: 2,
    parts: [{ headings: ['What you bring'], lines: ['Night pilotage in a busy harbour'] }],
  });
  await putRecord(page, 'fillfree', 'letters', {
    key: `job-1\u0000${profileId}`,
    jobId: 'job-1',
    profileId,
    posting: stamp,
    profile: profile.updatedAt,
    at: 1,
    job: { title: 'Harbour Pilot', company: 'Practice Studio', place: 'Portland, OR' },
    frame: {
      date: '12 December 2026',
      to: ['Practice Studio', 'Portland, OR'],
      greeting: 'Dear hiring team at Practice Studio,',
      signOff: 'Kind regards,',
      name: 'Alex Rivera',
    },
    paragraphs: paragraphs.map((words) => ({ words, flags: [] })),
    planted: [],
  });
}

/** The resume's profile with its place replaced by `location`, every part of it given. */
async function placeNamed(page: Page, location: Record<string, string>): Promise<void> {
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const profile = (await readStore(page, 'fillfree', 'profiles', profileId)) as {
    contact: Record<string, unknown>;
  };
  await putRecord(page, 'fillfree', 'profiles', {
    ...profile,
    contact: { ...profile.contact, location },
  });
}

/**
 * Answers "answer once" as onboarding's happy path does: no sponsorship needed in the United
 * States and needed everywhere else, would move, a month's notice, salary per job, gender not
 * said, ethnicity left for a form, no disability, not a veteran, and the rest of self-ID not said.
 */
async function answerOnce(page: Page, extensionId: string): Promise<void> {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  const question = (name: string) => page.getByRole('heading', { level: 2, name });
  await expect(question('Where can you already work?')).toBeVisible();
  await page
    .getByRole('radiogroup', { name: 'United States' })
    .getByText('No sponsorship needed')
    .click();
  await page.getByRole('button', { name: 'Save' }).click();
  for (const [asked, key] of [
    ['And everywhere else?', '1'],
    ['Would you move for a job?', '1'],
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
  ] as const) {
    await expect(question(asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  await expect(question('Which of these describe you?')).toBeFocused();
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  for (const [asked, key] of [
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your answers are saved.');
}

test.describe('the Greenhouse stand-in is shaped as the real page is', () => {
  test('a person fills a list by opening it, typing to narrow it, and choosing: the choice shows beside an input that stays empty', async ({
    page,
  }) => {
    await openStandIn(page, GREENHOUSE);
    const gender = page.getByLabel('Gender');

    // Closed, a list has no options anywhere in the page.
    await expect(page.getByRole('option')).toHaveCount(0);
    await gender.click();
    await expect(page.getByRole('option')).toHaveText([
      'Male',
      'Female',
      'Decline To Self Identify',
    ]);
    await expect(gender).toHaveAttribute('aria-expanded', 'true');
    await expect(gender).toHaveAttribute('aria-controls', 'react-select-gender-listbox');

    await gender.pressSequentially('fem');
    await expect(page.getByRole('option')).toHaveText(['Female']);
    await page.getByRole('option', { name: 'Female' }).click();

    // Chosen: the list is gone from the page again, and the input holds nothing.
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(gender).toHaveValue('');
    await expect(gender).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.single-value')).toHaveText('Female');
    expect((await siteSaw(page)).state['gender']).toBe('Female');
  });

  test('has no native list, a few-pixel input in each custom one, and a drawn but unseen required input beside each required one', async ({
    page,
  }) => {
    await openStandIn(page, GREENHOUSE);

    const shape = await page.evaluate(() => {
      const lists = [
        ...document.querySelectorAll<HTMLInputElement>('input[role="combobox"]'),
      ].filter((input) => input.type === 'text');
      const beside = [...document.querySelectorAll<HTMLInputElement>('input[required]')];
      const box = (element: Element) => {
        const { width, height } = element.getBoundingClientRect();
        return { width: Math.round(width), height: Math.round(height) };
      };
      return {
        natives: document.querySelectorAll('select').length,
        lists: lists.length,
        required: lists.filter((input) => input.getAttribute('aria-required') === 'true').length,
        widest: Math.max(...lists.map((input) => box(input).width)),
        beside: beside.length,
        // As measured on the real page: the list's full width and a line tall, see-through.
        besideDrawn: beside.every(
          (input) =>
            box(input).width > 300 &&
            box(input).height > 10 &&
            getComputedStyle(input).opacity === '0' &&
            input.tabIndex === -1 &&
            input.getAttribute('aria-hidden') === 'true',
        ),
        forms: document.forms.length,
      };
    });

    const { widest, ...rest } = shape;
    expect(rest).toEqual({
      natives: 0,
      lists: 8,
      required: 3,
      beside: 3,
      besideDrawn: true,
      forms: 1,
    });
    // As wide as one space in the page's font, which differs by machine: a few pixels, as the
    // real page's is (2 to 4 measured), never a field's width.
    expect(widest).toBeGreaterThanOrEqual(2);
    expect(widest).toBeLessThanOrEqual(8);
  });

  test('its fields are a framework’s: a value put in the plain way is thrown away', async ({
    page,
  }) => {
    await openStandIn(page, GREENHOUSE);

    const plain = await page.evaluate(() => {
      const input = document.getElementById('last_name') as HTMLInputElement;
      input.value = 'Haverkamp';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return input.value;
    });

    expect(plain).toBe('');
    expect((await siteSaw(page)).state['last_name']).toBe('');
    // Typed by a person, it's kept.
    await page.getByLabel('Last Name').pressSequentially('Haverkamp');
    expect((await siteSaw(page)).state['last_name']).toBe('Haverkamp');
  });
});

test.describe('fillfree on the Greenhouse stand-in', () => {
  test('reads its sixteen questions in order, and none of the site’s own helpers', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, GREENHOUSE);

    const fields = await readFields(serviceWorker, GREENHOUSE);

    // Not among them: the hidden input beside each required list, the phone's country picker
    // (in a container that isn't drawn), the bot check's text area, or the site's own buttons.
    expect(fields.map(({ kind, label, required }) => [kind, label, required])).toEqual([
      ['text', 'First Name', true],
      ['text', 'Last Name', true],
      ['text', 'Email', true],
      ['combobox', 'Country', true],
      ['tel', 'Phone', false],
      ['file', 'Resume/CV', true],
      ['file', 'Cover Letter', false],
      ['text', 'LinkedIn Profile', false],
      ['combobox', 'Are you legally authorised to work in the country this job is based in?', true],
      ['combobox', 'Will you now or in the future need sponsorship to work there?', true],
      ['combobox', 'How did you hear about this job?', false],
      ['longText', 'What draws you to working on the water?', true],
      ['combobox', 'Gender', false],
      ['combobox', 'Are you Hispanic/Latino?', false],
      ['combobox', 'Veteran Status', false],
      ['combobox', 'Disability Status', false],
    ]);
  });

  test('fills its text fields so the site’s own state has them, and a list by typing and choosing, leaving no trace', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, GREENHOUSE);

    expect(await typeInto(serviceWorker, GREENHOUSE, 'First Name', 'Linnea')).toEqual({
      done: true,
      value: 'Linnea',
    });
    expect(await typeInto(serviceWorker, GREENHOUSE, 'Phone', '+46 70 123 45 67')).toMatchObject({
      done: true,
    });
    expect(await typeInto(serviceWorker, GREENHOUSE, 'Country', 'Sweden')).toMatchObject({
      done: true,
    });

    // The site heard each as it hears a person, and the list is shut again with its choice shown.
    expect(await siteSaw(page)).toMatchObject({
      submissions: 0,
      state: { first_name: 'Linnea', phone: '+46 70 123 45 67', country: 'Sweden' },
    });
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(page.locator('#country')).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('reads a list’s choice back as its value, says it when it fills one, and doesn’t fill it twice', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, GREENHOUSE);

    // The choice shows beside the input, whose own value stays empty: it's read from there.
    expect(await typeInto(serviceWorker, GREENHOUSE, 'Country', 'Sweden')).toEqual({
      done: true,
      value: 'Sweden',
    });
    const country = (await readFields(serviceWorker, GREENHOUSE)).find(
      ({ label }) => label === 'Country',
    );
    expect(country?.value).toBe('Sweden');
    // It holds something now, so another fill leaves it as it is.
    expect(await typeInto(serviceWorker, GREENHOUSE, 'Country', 'Ireland')).toEqual({
      done: false,
      why: 'filled',
    });
    expect((await siteSaw(page)).state['country']).toBe('Sweden');
    // A choice the person made by hand reads the same way.
    await page.getByLabel('Gender').click();
    await page.getByRole('option', { name: 'Female' }).click();
    const gender = (await readFields(serviceWorker, GREENHOUSE)).find(
      ({ label }) => label === 'Gender',
    );
    expect(gender?.value).toBe('Female');
  });

  test('reads a closed list’s choices by opening it, leaves it shut, and chooses one by its words', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, GREENHOUSE);
    const sponsorship = 'Will you now or in the future need sponsorship to work there?';

    // As read, the list offers nothing: its options aren't on the page until it's opened.
    const asRead = (await readFields(serviceWorker, GREENHOUSE)).find(
      ({ label }) => label === sponsorship,
    );
    expect(asRead?.options).toEqual([]);

    expect(
      (await readChoices(serviceWorker, GREENHOUSE, sponsorship)).map(({ label }) => label),
    ).toEqual(['Yes', 'No']);
    // Opened to look, then shut, with nothing chosen and nothing typed.
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(page.locator('#question_4103')).toHaveAttribute('aria-expanded', 'false');
    expect((await siteSaw(page)).state['question_4103']).toBe('');

    expect(await chooseIn(serviceWorker, GREENHOUSE, sponsorship, 'No')).toEqual({
      done: true,
      value: 'No',
    });
    expect(await siteSaw(page)).toMatchObject({
      submissions: 0,
      state: { question_4103: 'No' },
    });
    await expect(page.getByRole('option')).toHaveCount(0);
    // It holds a choice now, so it isn't opened again.
    expect(await readChoices(serviceWorker, GREENHOUSE, sponsorship)).toEqual([]);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('attaches a file to the resume’s input, and turns down one the input doesn’t take', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, GREENHOUSE);
    const attached = (id: string) =>
      page.evaluate(
        (input) =>
          [...((document.getElementById(input) as HTMLInputElement).files ?? [])].map(
            ({ name, size }) => ({ name, size }),
          ),
        id,
      );

    // The cover letter's input lists what it takes (.pdf, .doc, .docx, .txt, .rtf): not a picture.
    expect(
      await attachTo(
        serviceWorker,
        GREENHOUSE,
        'Cover Letter',
        'src/assets/brand/mark.svg',
        'image/svg+xml',
      ),
    ).toEqual({ done: false, why: 'refused' });
    expect(await attached('cover_letter')).toEqual([]);

    expect(
      await attachTo(serviceWorker, GREENHOUSE, 'Resume/CV', 'src/resume/fixtures/alex-rivera.pdf'),
    ).toEqual({ done: true, value: 'alex-rivera.pdf' });
    expect(await attached('resume')).toMatchObject([{ name: 'alex-rivera.pdf' }]);
    expect((await attached('resume'))[0]?.size).toBeGreaterThan(1_000);
    expect((await siteSaw(page)).submissions).toBe(0);
  });

  test('from the side panel, fills what the profile covers on it and asks the rest, each list by its own choices, with nothing submitted', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
    await expect(runStatus(panel)).toHaveText('Ready to fill 7 of 16 fields.');

    await panel.getByRole('button', { name: 'Fill it' }).click();

    // The resume's own file among them, attached to the input under the site's "Attach" button.
    await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
    expect(
      await job
        .locator('#resume')
        .evaluate((input: HTMLInputElement) => [...(input.files ?? [])].map(({ name }) => name)),
    ).toEqual(['alex-rivera.pdf']);
    // Fields a framework controls took each fill: the site's own state has them. The country is
    // the one the profile's "Portland, OR" is in, chosen in the site's own list.
    const saw = await siteSaw(job);
    expect(saw.submissions).toBe(0);
    expect(saw.state).toMatchObject({
      first_name: 'Alex',
      last_name: 'Rivera',
      email: 'alex.rivera@example.com',
      country: 'United States',
    });
    expect(saw.state['phone']).not.toBe('');
    expect(saw.state['question_4101']).toContain('linkedin.com');
    // The cover letter's file is asked for first, as the form has it.
    await expect(card(panel).getByRole('heading')).toHaveText('Cover Letter');
    await card(panel).getByRole('button', { name: 'Skip' }).click();
    // The other lists are all the person's today: with no answers saved, they're questions
    // fillfree never guesses or can't answer. Each is asked on a card, with the choices its list
    // shows only once it's opened: fillfree opens it to read them, and shuts it.
    const authorised = 'Are you legally authorised to work in the country this job is based in?';
    await expect(card(panel).getByRole('heading')).toHaveText(authorised);
    await expect(card(panel).getByRole('group').getByRole('button')).toHaveText(['Yes', 'No']);
    // The list's own "Select..." is neither a choice nor a hint.
    await expect(card(panel)).not.toContainText('Select');
    await expect(job.getByRole('option')).toHaveCount(0);

    // The choice pressed is chosen in the list, and the next list is read in its turn.
    await card(panel).getByRole('button', { name: 'Yes' }).click();
    await expect(runStatus(panel)).toHaveText('Filled 8 of 16 fields. 8 left for you.');
    expect((await siteSaw(job)).state['question_4102']).toBe('Yes');
    await expect(card(panel).getByRole('heading')).toHaveText(/sponsorship/);
    // A wrong press is put right from the panel: the question comes back with what was
    // answered, and another choice goes into the site's own list over it.
    await panel.getByRole('button', { name: 'Change my last answer' }).click();
    await expect(card(panel)).toContainText('You answered “Yes”. Choose again, or keep it.');
    await card(panel).getByRole('button', { name: 'No' }).click();
    await expect.poll(async () => (await siteSaw(job)).state['question_4102']).toBe('No');
    await expect(job.getByRole('option')).toHaveCount(0);
    await expect(card(panel).getByRole('heading')).toHaveText(/sponsorship/);
    await expect(card(panel).getByRole('group').getByRole('button')).toHaveText(['Yes', 'No']);
    await expect(job.getByRole('option')).toHaveCount(0);

    // Skipped, each stays for the page: the seven left to ask, with the cover letter's file.
    expect(await skipEvery(panel)).toBe(7);
    await expect(
      panel.getByRole('region', { name: 'Still to do on the page' }).getByRole('listitem'),
    ).toHaveCount(8);
    await expect(job.getByRole('option')).toHaveCount(0);
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('from the side panel, attaches the cover letter they wrote for this job after the resume, as the PDF its page makes', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await keepLetter(page, [
      'I have brought ships into busy harbours by night for six years.',
      'I would be glad to talk.',
    ]);
    const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
    // The job's application is kept, so the panel says so in a status of its own above the run's.
    const run = panel.getByRole('status').filter({ hasText: /^(Ready to fill|Filled)/ });

    // One more than the profile fills alone: the letter, shown before "Fill it" with its length.
    await expect(run).toHaveText('Ready to fill 8 of 16 fields.');
    const letter = panel
      .getByRole('region', { name: 'What goes in' })
      .getByRole('listitem')
      .filter({ hasText: 'Cover Letter' });
    await expect(letter).toContainText(LETTER_FILE);
    await expect(letter).toContainText('Your cover letter for this job, 18 words.');

    await panel.getByRole('button', { name: 'Fill it' }).click();

    await expect(run).toHaveText('Filled 8 of 16 fields. 8 left for you.');
    const held = (id: string) =>
      job.locator(`#${id}`).evaluate(async (input: HTMLInputElement) =>
        Promise.all(
          [...(input.files ?? [])].map(async (file) => ({
            name: file.name,
            type: file.type,
            head: new TextDecoder().decode((await file.arrayBuffer()).slice(0, 5)),
            size: file.size,
          })),
        ),
      );
    expect(await held('resume')).toMatchObject([{ name: 'alex-rivera.pdf' }]);
    const [file] = await held('cover_letter');
    expect(file).toMatchObject({ name: LETTER_FILE, type: 'application/pdf', head: '%PDF-' });
    expect(file?.size).toBeGreaterThan(1_000);
    // In the run's list with the paperclip, as a letter chosen on its card is.
    const did = panel.getByRole('list', { name: 'What fillfree did' });
    await did.getByRole('button', { name: /^Show all/ }).click();
    await expect(did.getByText('Attached your cover letter')).toBeVisible();
    // Its card isn't asked: the next is the first list's.
    await expect(card(panel).getByRole('heading')).toHaveText(/legally authorised/);
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('before anything is pressed for a page, a list’s card offers to read its choices, and reads them when asked', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    // A profile that names no place, so the country is the person's and its list the first card.
    await placeNamed(page, { city: '', region: '', country: '', postalCode: '' });
    const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(card(panel).getByRole('heading')).toHaveText('Country');

    // The panel is opened afresh beside the form as the run left it: nothing here for fillfree
    // to fill, and nothing pressed yet, so it only reads the page and opens no list.
    await panel.reload();
    await expect(runStatus(panel)).toHaveText('Nothing here fillfree can fill. 10 left for you.');
    await expect(card(panel).getByRole('heading')).toHaveText('Country');
    await expect(card(panel).getByRole('group')).toHaveCount(0);
    await expect(card(panel)).toContainText('fillfree opens the list on the page to read them.');

    await card(panel).getByRole('button', { name: 'Show its choices' }).click();

    await expect(card(panel).getByRole('group').getByRole('button')).toHaveCount(8);
    await expect(job.getByRole('option')).toHaveCount(0);
    // Read, and nothing chosen: the site holds no country.
    expect((await siteSaw(job)).state['country']).toBe('');
  });

  test('from the side panel, opens the lists the person has saved answers for and chooses what says them', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await answerOnce(page, extensionId);
    const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
    // Five the profile covers, the resume's file, and three lists it will open for answers
    // saved on "answer once".
    await expect(runStatus(panel)).toHaveText('Ready to fill 10 of 16 fields.');

    await panel.getByRole('button', { name: 'Fill it' }).click();

    await expect(runStatus(panel)).toHaveText('Filled 10 of 16 fields. 6 left for you.');
    // Each saved answer in the list's own words, chosen from options that weren't on the page
    // until the run opened the list.
    expect(await siteSaw(job)).toMatchObject({
      submissions: 0,
      state: {
        gender: 'Decline To Self Identify',
        disability_status: 'No, I do not have a disability and have not had one in the past',
        veteran_status: 'I am not a protected veteran',
        // Not answered: neither names a country, so each is theirs (SPEC 2.4); and they saved
        // no answer on ethnicity.
        question_4102: '',
        question_4103: '',
        hispanic_ethnicity: '',
      },
    });
    await expect(job.getByRole('option')).toHaveCount(0);
    await expect(panel.getByRole('list', { name: 'What fillfree did' })).toContainText(
      'Used your saved gender answer',
    );
    // What's left is asked, and skipped, each stays for the page: five questions and a file.
    expect(await skipEvery(panel)).toBe(6);
    const left = panel
      .getByRole('region', { name: 'Still to do on the page' })
      .getByRole('listitem');
    await expect(left).toHaveCount(6);
    await expect(left.filter({ hasText: 'Gender' })).toHaveCount(0);
  });
});
