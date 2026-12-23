import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { findTraces } from './page-traces';
import {
  ASHBY,
  attachTo,
  cardIn,
  chooseIn,
  daysOn,
  openStandIn,
  panelBeside,
  readFields,
  runStatus,
  siteSaw,
  skipTo,
  typeInto,
} from './sites';

/*
 * The stand-in for an Ashby application page, and fillfree on it. The first tests hold the
 * stand-in to the skeleton measured on a real page. The rest say what fillfree does there. A gap
 * still open is written as what should be true and marked as expected to fail, so it turns into a
 * failure to clear the day it's fixed.
 */

const SPONSORSHIP = 'Will you now or in the future need sponsorship to work in the United Kingdom?';
const SPONSORSHIP_NAME = '3e9c5f4a-ad6b-4f8c-8a4b-8b7d6e5f4a3c';
const LINKEDIN_NAME = '0b6f2c1d-7a3e-4c59-9d18-5e4a3b2c1d0f';
const RESUME = 'src/resume/fixtures/alex-rivera.pdf';

/** The answers as the site holds them. */
const held = async (page: Parameters<typeof siteSaw>[0]) => (await siteSaw(page)).state;

test.describe('the Ashby stand-in is shaped as the real page is', () => {
  test('has no form: a question is a label and then its control, and the star for “required” is drawn, not written', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);

    const shape = await page.evaluate(() => {
      const labels = [...document.querySelectorAll<HTMLLabelElement>('#form label.title')];
      const starred = labels.filter((label) => label.classList.contains('required'));
      return {
        forms: document.forms.length,
        shadowRoots: [...document.querySelectorAll('*')].filter((each) => each.shadowRoot).length,
        questions: labels.length,
        starred: starred.length,
        // The star is the stylesheet's, so no label's own words hold one.
        starInWords: labels.some((label) => label.textContent.includes('*')),
        starDrawn: starred.every((label) => getComputedStyle(label, '::after').content === '"*"'),
        // Only the boxes for words say they're required themselves.
        requiredControls: [...document.querySelectorAll('#form [required]')].map(
          (each) => each.tagName,
        ),
        ariaRequired: document.querySelectorAll('[aria-required]').length,
      };
    });

    expect(shape).toEqual({
      forms: 0,
      shadowRoots: 0,
      questions: 14,
      starred: 9,
      starInWords: false,
      starDrawn: true,
      requiredControls: ['INPUT', 'INPUT', 'INPUT', 'TEXTAREA', 'INPUT'],
      ariaRequired: 0,
    });
  });

  test('a yes or no is two buttons over a box that isn’t drawn, under a label that names nothing', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);
    const question = page.locator('.entry', { hasText: SPONSORSHIP });
    const box = question.locator('input[type="checkbox"]');
    const pressed = () =>
      question
        .locator('button')
        .evaluateAll((buttons) =>
          buttons.map((button) => `${button.textContent}: ${button.getAttribute('aria-pressed')}`),
        );

    expect(
      await question.evaluate((block) => {
        const label = block.querySelector('label');
        return {
          labelNames: label?.htmlFor ? document.getElementById(label.htmlFor) : null,
          roles: [...block.querySelectorAll('[role]')].length,
          radios: block.querySelectorAll('input[type="radio"]').length,
        };
      }),
    ).toEqual({ labelNames: null, roles: 0, radios: 0 });
    await expect(box).toBeHidden();
    expect(await pressed()).toEqual(['Yes: false', 'No: false']);
    expect((await held(page))[SPONSORSHIP_NAME]).toBeUndefined();

    // Pressed, a button says so, and the box is ticked for yes alone: unanswered and "no" look
    // the same in the box.
    await question.getByRole('button', { name: 'Yes' }).click();
    expect(await pressed()).toEqual(['Yes: true', 'No: false']);
    expect(await box.isChecked()).toBe(true);
    await question.getByRole('button', { name: 'No' }).click();
    expect(await pressed()).toEqual(['Yes: false', 'No: true']);
    expect(await box.isChecked()).toBe(false);
    expect((await held(page))[SPONSORSHIP_NAME]).toBe('no');
    expect((await siteSaw(page)).submissions).toBe(0);
  });

  test('the typeahead has no name of any kind; its list is drawn outside its question once typed in, and a click takes a result', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);
    const box = page.locator('input[role="combobox"]');
    const options = page.locator('[role="listbox"] [role="option"]');

    expect(
      await box.evaluate((input: HTMLInputElement) => ({
        names: ['id', 'name', 'aria-label', 'aria-labelledby'].filter((name) =>
          input.hasAttribute(name),
        ),
        labels: input.labels?.length,
      })),
    ).toEqual({ names: [], labels: 0 });
    await box.click();
    await expect(page.locator('[role="listbox"]')).toHaveCount(0);

    await box.pressSequentially('Swe');
    await expect(options).toHaveText(['Sweden', 'Swedesboro, New Jersey, United States']);
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(
      await page.locator('[role="listbox"]').evaluate((list) => ({
        // Named by the box, and nowhere inside the question's own block.
        controlled:
          document.querySelector('[aria-controls]')?.getAttribute('aria-controls') === list.id,
        inQuestion: list.closest('.entry') !== null,
        marked: [...list.children].map((option) => option.getAttribute('aria-selected')),
      })),
    ).toEqual({ controlled: true, inQuestion: false, marked: ['true', 'false'] });

    // A mouse-down alone takes nothing; a click does, and the list goes.
    await options.first().dispatchEvent('mousedown');
    await expect(options).toHaveCount(2);
    await options.first().click();
    await expect(box).toHaveValue('Sweden');
    await expect(page.locator('[role="listbox"]')).toHaveCount(0);
    expect(await box.getAttribute('aria-controls')).toBeNull();
    expect((await held(page))['country']).toBe('Sweden');
  });

  test('has two file inputs, a pixel square each, and the first is the site’s own reader, which writes over the name and the email', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);
    const inputs = page.locator('#form input[type="file"]');

    expect(
      await inputs.evaluateAll((files) =>
        files.map((file) => {
          const box = file.getBoundingClientRect();
          return { id: file.id, size: `${String(box.width)}x${String(box.height)}` };
        }),
      ),
    ).toEqual([
      { id: '', size: '1x1' },
      { id: '_systemfield_resume', size: '1x1' },
    ]);
    // The reader's input comes before its pane's own words, so nothing ahead of it in the pane
    // says what it is: the nearest words before it are the tabs'.
    expect(
      await inputs.first().evaluate((input) => ({
        first: input.parentElement?.firstElementChild === input,
        wordsAfter: input.parentElement?.textContent.includes('Autofill from resume'),
      })),
    ).toEqual({ first: true, wordsAfter: true });
    // Its box and its pane have the names the real page gives them, beside its hashed ones.
    expect(
      await inputs
        .first()
        .evaluate((input) => [
          input.parentElement?.className.includes('ashby-application-form-autofill-input-root'),
          input.parentElement?.parentElement?.className.includes(
            'ashby-application-form-autofill-pane',
          ),
        ]),
    ).toEqual([true, true]);
    await page.getByLabel('Name').fill('Linnea Haverkamp');

    await inputs.first().setInputFiles(RESUME);

    await expect(page.getByLabel('Name')).toHaveValue('Name From The Resume');
    expect(await held(page)).toMatchObject({
      autofill: 'alex-rivera.pdf',
      _systemfield_email: 'from.the.resume@example.com',
    });
  });

  test('a group is a fieldset with no legend whose first label is its question, each choice see-through over the site’s own drawing', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);

    expect(
      await page.locator('#form fieldset').evaluateAll((sets) =>
        sets.map((set) => ({
          legend: set.querySelector('legend') !== null,
          question: set.firstElementChild?.tagName,
          questionNames: (set.firstElementChild as HTMLLabelElement).htmlFor,
          kinds: [...new Set([...set.querySelectorAll('input')].map((input) => input.type))],
          opacity: [
            ...new Set(
              [...set.querySelectorAll('input')].map((input) => getComputedStyle(input).opacity),
            ),
          ],
        })),
      ),
    ).toEqual([
      { legend: false, question: 'LABEL', questionNames: '', kinds: ['checkbox'], opacity: ['0'] },
      { legend: false, question: 'LABEL', questionNames: '', kinds: ['radio'], opacity: ['0'] },
      // The consent: a radio group of one, its question's label naming the group (measured).
      {
        legend: false,
        question: 'LABEL',
        questionNames: '9f0e1d2c-3b4a-4c5d-8e6f-7a8b9c0d1e2f',
        kinds: ['radio'],
        opacity: ['0'],
      },
    ]);
    // A box's own name is its choice's words.
    await page.getByLabel('Swedish').check();
    expect((await held(page))['Which languages do you work in?']).toBe('Swedish');
  });
});

test.describe('fillfree on the Ashby stand-in', () => {
  test('reads the questions asked in boxes for words, with what each says of itself', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);

    expect(
      fields
        .filter(({ kind }) => ['text', 'email', 'longText'].includes(kind))
        .map(({ kind, label, required }) => [kind, label, required]),
    ).toEqual([
      ['text', 'Name', true],
      ['email', 'Email', true],
      ['text', 'LinkedIn profile', true],
      ['text', 'Current company', false],
      ['longText', 'What draws you to working on the water?', true],
      ['longText', 'Anything else we should know?', false],
    ]);
  });

  test('fills a box for words so the site holds it, and attaches a resume to the resume’s own input, with nothing sent and no trace', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, ASHBY);

    expect(
      await typeInto(serviceWorker, ASHBY, 'LinkedIn profile', 'linkedin.com/in/linnea-example'),
    ).toMatchObject({ done: true });
    expect(await attachTo(serviceWorker, ASHBY, 'Resume', RESUME)).toEqual({
      done: true,
      value: 'alex-rivera.pdf',
    });

    expect(await held(page)).toEqual({
      [LINKEDIN_NAME]: 'linkedin.com/in/linnea-example',
      _systemfield_resume: 'alex-rivera.pdf',
    });
    expect((await siteSaw(page)).submissions).toBe(0);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('doesn’t take the site’s own resume reader for a question', async ({
    page,
    serviceWorker,
  }) => {
    // The first file input is Ashby's own "autofill from resume": a tool of the site's, and
    // no question of the form.
    await openStandIn(page, ASHBY);

    const files = (await readFields(serviceWorker, ASHBY)).filter(({ kind }) => kind === 'file');

    expect(files.map(({ label }) => label)).toEqual(['Resume']);
  });

  test('reads “required” from the star a site draws on a question’s label', async ({
    page,
    serviceWorker,
  }) => {
    // The star is a class on the label, drawn by the stylesheet: nothing on the control and
    // nothing in the words says the resume, the typeahead or the yes or no is required.
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);

    const required = (asked: string) => fields.find(({ label }) => label === asked)?.required;

    expect(
      ['Resume', 'Which country will you work from?', SPONSORSHIP].map((asked) => required(asked)),
    ).toEqual([true, true, true]);
  });

  test('reads the typeahead by its question, not by the words it holds while empty', async ({
    page,
    serviceWorker,
  }) => {
    // The label before the box names no element and the box has no name: the label is still
    // its question, and the words the box shows while empty aren't.
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);

    expect(fields.filter(({ kind }) => kind === 'combobox').map(({ label }) => label)).toEqual([
      'Which country will you work from?',
    ]);
  });

  test('reads a yes or no asked as two buttons, and answers it by pressing one', async ({
    page,
    serviceWorker,
  }) => {
    // Two buttons that say whether they're pressed, under a label that names nothing: one
    // question with two choices, answered by pressing one.
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);
    expect(
      fields
        .filter(({ label }) => label === SPONSORSHIP)
        .map(({ kind, value, options }) => [kind, value, options.map((each) => each.label)]),
    ).toEqual([['choice', '', ['Yes', 'No']]]);

    expect(await chooseIn(serviceWorker, ASHBY, SPONSORSHIP, 'No')).toEqual({
      done: true,
      value: 'No',
    });
    expect((await held(page))[SPONSORSHIP_NAME]).toBe('no');
    // Read again, it holds the answer, and it's the one question there: the box that isn't
    // drawn isn't another.
    const after = await readFields(serviceWorker, ASHBY);
    expect(
      after.filter(({ label }) => label === SPONSORSHIP).map(({ kind, value }) => [kind, value]),
    ).toEqual([['choice', 'No']]);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('reads a group’s question from its first label when its fieldset has no legend', async ({
    page,
    serviceWorker,
  }) => {
    // With no legend, the group's question is the label the fieldset starts with.
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);
    // Found by their own first choice, whatever else is read as a choice by then.
    const asked = (choice: string) =>
      fields.find(({ options }) => options[0]?.label === choice)?.label;

    expect([asked('English'), asked('Woman')]).toEqual([
      'Which languages do you work in?',
      'How do you describe your gender?',
    ]);
  });

  test('reads a group of boxes as one question with its choices, and a radio group of one as a lone box', async ({
    page,
    serviceWorker,
  }) => {
    // Four boxes in a fieldset that holds nothing else, each with a name of its own: one
    // question, each box a choice.
    await openStandIn(page, ASHBY);

    const fields = await readFields(serviceWorker, ASHBY);

    expect(
      fields
        .filter(({ kind }) => kind === 'checkboxes' || kind === 'checkbox')
        .map(({ kind, label, options }) => [kind, label, options.map((each) => each.label)]),
    ).toEqual([
      [
        'checkboxes',
        'Which languages do you work in?',
        ['English', 'French', 'Swedish', 'Another language'],
      ],
      // The consent is a box the person ticks, asked by its question: no choice to pick.
      [
        'checkbox',
        "I understand the information I submit will be used as Practice Studio's applicant privacy notice says.",
        [],
      ],
    ]);
  });

  test('from the side panel, the resume goes to the resume’s own box, and the site’s reader gets nothing', async ({
    context,
    page,
    extensionId,
  }) => {
    // The first input that asks for a resume is the site's own reader, which would write what
    // it read over the name and the email: it isn't the resume question, and gets nothing.
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, ASHBY);
    await expect(runStatus(panel)).toHaveText('Ready to fill 6 of 14 fields.');
    // What goes in, before "Fill it": a row for each of the six, by the form's question, under
    // where it comes from: the profile's five, then the resume.
    const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect(proposed).toHaveCount(6);
    await expect(proposed).toContainText([
      /^Name.*Alex Rivera$/,
      /^Email.*alex\.rivera@example\.com$/,
      /^LinkedIn profile.*linkedin\.com\/in\/alex-rivera-example$/,
      /^Current company.*Parcel$/,
      /^Which country will you work from\?.*United States$/,
      /^Resume.*alex-rivera\.pdf$/,
    ]);
    // Nothing is in the page until "Fill it".
    expect(await held(job)).toEqual({});

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toContainText('Filled');

    const state = await held(job);
    expect(state['autofill']).toBeUndefined();
    expect(state['_systemfield_resume']).toBe('alex-rivera.pdf');
    // The person's own name and email, not what the site's reader would have written.
    expect(state).toMatchObject({
      _systemfield_name: 'Alex Rivera',
      _systemfield_email: 'alex.rivera@example.com',
    });
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('from the side panel, the consent is asked as a box to tick, and one press ticks it', async ({
    context,
    page,
    extensionId,
  }) => {
    const CONSENT =
      "I understand the information I submit will be used as Practice Studio's applicant privacy notice says.";
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, ASHBY);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/);
    await skipTo(panel, CONSENT);

    // The question as its words, what ticking says beneath it, and one press: no choice to pick.
    await expect(cardIn(panel)).toContainText(
      "I have read and acknowledge Practice Studio's applicant privacy notice.",
    );
    await expect(cardIn(panel).getByRole('group')).toHaveCount(0);
    await cardIn(panel).getByRole('button', { name: 'Tick this box' }).click();

    await expect
      .poll(async () => (await held(job))['9f0e1d2c-3b4a-4c5d-8e6f-7a8b9c0d1e2f'])
      .toBe('on');
    expect((await siteSaw(job)).submissions).toBe(0);
    // A radio can't be taken back by a press, as a box can: the page keeps it, and says so.
    await panel.getByRole('button', { name: 'Change my last answer' }).click();
    await cardIn(panel).getByRole('button', { name: 'Untick it' }).click();
    await expect(panel.getByText('The page didn’t take that change')).toBeVisible();
    // Its code, and a report that names the board, never the page's address.
    await expect(panel.getByRole('link', { name: 'Report it' })).toHaveAttribute(
      'href',
      `chrome-extension://${extensionId}/dashboard.html#/report?code=E305&site=Ashby&step=form`,
    );
    expect((await held(job))['9f0e1d2c-3b4a-4c5d-8e6f-7a8b9c0d1e2f']).toBe('on');
  });
});

/*
 * The date picker in New York, west of London, where a browser reads 2027-01-15 as the evening of
 * the 14th: there, the real page's picker kept January 14 for it (measured).
 */
test.describe('the Ashby stand-in’s date picker, in New York', () => {
  test.use({ browserZone: 'America/New_York' });

  test('keeps only a day it reads, as the real one does: written its own way, or as the browser reads other words', async ({
    page,
  }) => {
    await openStandIn(page, ASHBY);
    const box = page.locator('.react-datepicker__input-container input');
    const typed = async (words: string) => {
      await box.fill('');
      await box.pressSequentially(words);
      await box.press('Tab');
      return { shown: await box.inputValue(), kept: (await held(page))['start'] };
    };

    expect(await typed('01/15/2027')).toEqual({ shown: '01/15/2027', kept: '01/15/2027' });
    expect(await typed('January 15, 2027')).toEqual({ shown: '01/15/2027', kept: '01/15/2027' });
    expect(await typed('2027-01-15')).toEqual({ shown: '01/14/2027', kept: '01/14/2027' });
    // Words that aren't a day are dropped once the box is left.
    expect(await typed('In a month')).toEqual({ shown: '', kept: undefined });
  });

  test('from the side panel, a saved start goes in as the picker writes a day, and the site keeps that day', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await saveAnswers(page, [], [{ topic: 'start', choice: 'two-weeks', date: null }]);
    const { panel, job } = await panelBeside(context, extensionId, ASHBY);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/);

    const inTwoWeeks = await daysOn(job, 14);
    expect((await held(job))['start']).toBe(inTwoWeeks);
    await expect(job.locator('.react-datepicker__input-container input')).toHaveValue(inTwoWeeks);
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('with no start saved, its card asks for a day in the browser’s own picker, and the site keeps the day picked', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, ASHBY);
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/);
    await skipTo(panel, 'When could you start?');

    await cardIn(panel).locator('input[type=date]').fill('2027-01-15');
    await cardIn(panel).getByRole('button', { name: 'Fill it in' }).click();

    await expect.poll(async () => (await held(job))['start']).toBe('01/15/2027');
    await expect(job.locator('.react-datepicker__input-container input')).toHaveValue('01/15/2027');
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});
