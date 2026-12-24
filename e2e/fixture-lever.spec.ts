import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { findTraces } from './page-traces';
import { withPilot } from './panel-page';
import {
  answerBoards,
  attachTo,
  chooseIn,
  LEVER,
  LEVER_POSTED,
  LEVER_POSTING,
  openStandIn,
  panelBeside,
  readFields,
  runStatus,
  serveAt,
  siteSaw,
  typeInto,
} from './sites';

/*
 * The stand-in for a Lever application page, and fillfree on it. The first tests hold the
 * stand-in to the skeleton measured on a real page. The rest say what fillfree does there. A gap
 * still open is written as what should be true and marked as expected to fail, so it turns into a
 * failure to clear the day it's fixed.
 */

/** The form as the site would send it, less its own hidden bookkeeping and whatever is empty. */
async function sent(page: Parameters<typeof siteSaw>[0]): Promise<Record<string, string>> {
  const { state } = await siteSaw(page);
  return Object.fromEntries(
    Object.entries(state).filter(
      ([name, value]) => value !== '' && !name.includes('baseTemplate') && name !== 'accountId',
    ),
  );
}

const CARD = 'cards[7a1c2e4b-0d3f-4a5b-8c6d-9e0f1a2b3c4d]';

test.describe('the Lever stand-in is shaped as the real page is', () => {
  test('an employer’s question has no label, legend or ARIA name: its words are a plain block before its controls', async ({
    page,
  }) => {
    await openStandIn(page, LEVER);

    const shape = await page.evaluate(() => {
      const cards = [
        ...document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
          '[name^="cards["]:not([type="hidden"])',
        ),
      ];
      const named = (control: Element) =>
        control.hasAttribute('aria-label') ||
        control.hasAttribute('aria-labelledby') ||
        control.closest('fieldset') !== null;
      const boxes = cards.filter((control) => ['radio', 'checkbox'].includes(control.type));
      const others = cards.filter((control) => !boxes.includes(control));
      return {
        questions: document.querySelectorAll('[data-qa="additional-cards"] > ul > li').length,
        // A text field, a list and a text area: no label at all.
        unlabelled: others.every((control) => control.labels?.length === 0 && !named(control)),
        // A box's label is its own option's words and nothing of the question.
        optionOnly: boxes.every(
          (box) => box.labels?.length === 1 && box.labels[0]?.textContent.trim() === box.value,
        ),
        noneNamed: !boxes.some(named),
        definitions: document.querySelectorAll('input[type="hidden"][name$="[baseTemplate]"]')
          .length,
      };
    });

    expect(shape).toEqual({
      questions: 6,
      unlabelled: true,
      optionOnly: true,
      noneNamed: true,
      definitions: 2,
    });
  });

  test('the button a person presses isn’t a submit button, the real one is out of sight, and a cookie bar lies over the window’s foot', async ({
    page,
  }) => {
    await openStandIn(page, LEVER);

    await expect(page.getByRole('button', { name: 'Submit application' })).toHaveAttribute(
      'type',
      'button',
    );
    await expect(page.locator('button[type="submit"]')).toBeHidden();
    const bar = await page.locator('[data-cookies]').boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBe(height);
    // Dismissed by the person, it goes; fillfree never presses it.
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.locator('[data-cookies]')).toHaveCount(0);
    expect((await siteSaw(page)).submissions).toBe(0);
  });

  test('a location counts only once it’s picked from the site’s own dropdown, and words left unpicked go with the focus', async ({
    page,
  }) => {
    await openStandIn(page, LEVER);
    const location = page.getByLabel('Current location');

    await location.pressSequentially('Atlantis');
    await expect(page.getByText('Nowhere by that name. Try another place.')).toBeVisible();
    expect(await sent(page)).toEqual({ location: 'Atlantis' });
    // Left with nothing picked, the box is emptied.
    await location.blur();
    await expect(location).toHaveValue('');

    await location.pressSequentially('ysta');
    await page.getByText('Ystad, SWE', { exact: true }).click();
    // A place is its town, a region where the site has one, and its country's three letters.
    const picked = { location: 'Ystad, SWE', selectedLocation: '{"name":"Ystad, SWE","id":"p4"}' };
    expect(await sent(page)).toEqual(picked);
    await location.blur();
    expect(await sent(page)).toEqual(picked);
  });

  test('the dropdown has no roles; a key pressed before the words starts its lookup, and a result is taken on mouse-down or with the arrow and Enter', async ({
    page,
  }) => {
    await openStandIn(page, LEVER);
    const location = page.getByLabel('Current location');
    const results = page.locator('.dropdown-container .dropdown-results .dropdown-location');
    const send = (type: string) =>
      results.first().evaluate((result, event) => {
        result.dispatchEvent(new MouseEvent(event, { bubbles: true, cancelable: true }));
      }, type);

    // Words put in with no key pressed, as a script's `input` event does: the dropdown opens
    // and the site looks nothing up, so it says neither a place nor that there's none.
    await location.evaluate((box: HTMLInputElement) => {
      box.value = 'Portland';
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('.dropdown-container')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(results).toHaveCount(0);
    await expect(page.locator('.dropdown-no-results')).toBeHidden();

    // A key first, as typing sends, and the results come a moment later, as plain blocks.
    await location.fill('');
    await location.pressSequentially('Portland');
    await expect(results).toHaveText([
      'Portland, OR, USA',
      'Portland, ME, USA',
      'Portland, VIC, AUS',
    ]);
    expect(
      await page.evaluate(() =>
        [
          document.querySelector('input[name="location"]'),
          ...document.querySelectorAll('.dropdown-container, .dropdown-container *'),
        ].flatMap((each) =>
          (each?.getAttributeNames() ?? []).filter(
            (name) => name === 'role' || name.startsWith('aria-'),
          ),
        ),
      ),
    ).toEqual([]);

    // A click with no mouse-down before it picks nothing; the mouse-down is what picks.
    await send('click');
    expect((await sent(page))['selectedLocation']).toBeUndefined();
    await send('mousedown');
    expect(await sent(page)).toEqual({
      location: 'Portland, OR, USA',
      selectedLocation: '{"name":"Portland, OR, USA","id":"p1"}',
    });
    await expect(page.locator('.dropdown-container')).toBeHidden();

    // From the keyboard: the arrow marks a result, and Enter takes it without sending the form.
    await location.fill('');
    await location.pressSequentially('Portland');
    await expect(results).toHaveCount(3);
    await location.press('ArrowDown');
    await location.press('ArrowDown');
    await expect(results.nth(1)).toHaveClass(/dropdown-location-active/);
    await location.press('Enter');
    expect((await sent(page))['location']).toBe('Portland, ME, USA');
    expect((await siteSaw(page)).submissions).toBe(0);
  });

  test('attaching a resume has the site write its own reading over the name, the email and the phone', async ({
    page,
  }) => {
    await openStandIn(page, LEVER);
    await page.getByLabel('Full name').fill('Linnea Haverkamp');

    await page.locator('input[name="resume"]').setInputFiles('src/resume/fixtures/alex-rivera.pdf');

    await expect(page.getByText('Resume read.')).toBeVisible();
    expect(await sent(page)).toMatchObject({
      resume: 'alex-rivera.pdf',
      name: 'Name From The Resume',
      email: 'from.the.resume@example.com',
    });
  });
});

test.describe('fillfree on the Lever stand-in', () => {
  test('reads its sixteen questions in order, finding the words of the ones with no label', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    const fields = await readFields(serviceWorker, LEVER);

    const starts = [
      ['file', 'Resume/CV'],
      ['text', 'Full name'],
      ['email', 'Email'],
      ['text', 'Phone'],
      // A typeahead, though nothing on it says so: the site's own list is under it.
      ['combobox', 'Current location'],
      ['text', 'Current company'],
      ['text', 'LinkedIn URL'],
      ['text', 'GitHub URL'],
      ['text', 'Portfolio URL'],
      ['choice', 'Are you legally authorised to work in the country this job is based in?'],
      ['choice', 'Will you now or in the future need sponsorship to work there?'],
      ['select', 'When could you start?'],
      ['checkboxes', 'Which languages do you work in?'],
      ['text', 'How did you hear about this job?'],
      ['longText', 'What draws you to working on the water?'],
      ['longText', 'Additional information'],
    ];
    expect(fields.map(({ kind }) => kind)).toEqual(starts.map(([kind]) => kind));
    for (const [index, [, start = '']] of starts.entries()) {
      expect(fields[index]?.label.startsWith(start)).toBe(true);
    }
    // Each group's choices are its own, and none of the site's hidden bookkeeping is a question.
    expect(fields[9]?.options.map(({ label }) => label)).toEqual(['Yes', 'No']);
    expect(fields[12]?.options.map(({ label }) => label)).toEqual([
      'English',
      'French',
      'Swedish',
      'Another language',
    ]);
  });

  test('fills a text field, a choice and a list on it, with nothing submitted and no trace', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    expect(await typeInto(serviceWorker, LEVER, 'Email', 'linnea.h@example.com')).toMatchObject({
      done: true,
    });
    expect(await chooseIn(serviceWorker, LEVER, 'Are you legally authorised', 'Yes')).toEqual({
      done: true,
      value: 'Yes',
    });
    expect(await chooseIn(serviceWorker, LEVER, 'When could you start?', 'In a month')).toEqual({
      done: true,
      value: 'In a month',
    });

    expect(await sent(page)).toEqual({
      email: 'linnea.h@example.com',
      [`${CARD}[field0]`]: 'Yes',
      [`${CARD}[field2]`]: 'In a month',
    });
    expect((await siteSaw(page)).submissions).toBe(0);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('names each question by its own words: no required mark, and not the site’s own link over the resume', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    const fields = await readFields(serviceWorker, LEVER);

    expect(fields.map(({ label }) => label)).toEqual([
      // Not "Resume/CV✱ Attach resume/CV": the label wraps the site's "attach" link too.
      'Resume/CV',
      'Full name',
      'Email',
      'Phone',
      'Current location',
      'Current company',
      'LinkedIn URL',
      'GitHub URL',
      'Portfolio URL',
      'Are you legally authorised to work in the country this job is based in?',
      'Will you now or in the future need sponsorship to work there?',
      'When could you start?',
      'Which languages do you work in?',
      'How did you hear about this job?',
      'What draws you to working on the water?',
      'Additional information',
    ]);
    // Required where the site marks it, the resume included, whose only sign is the mark.
    expect(fields.filter(({ required }) => required).map(({ label }) => label)).toEqual([
      'Resume/CV',
      'Full name',
      'Email',
      'Current location',
      'Are you legally authorised to work in the country this job is based in?',
      'Will you now or in the future need sponsorship to work there?',
      'When could you start?',
      'Which languages do you work in?',
    ]);
  });

  test('attaches a file to the resume’s input, unseen under the site’s own link, and the site reads it', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    expect(
      await attachTo(serviceWorker, LEVER, 'Resume/CV', 'src/resume/fixtures/alex-rivera.pdf'),
    ).toEqual({ done: true, value: 'alex-rivera.pdf' });

    // The site has the file, and does what it does with one: reads it, then writes what it
    // found over the name, the email and the phone. So a run attaches before it fills.
    expect((await sent(page))['resume']).toBe('alex-rivera.pdf');
    await expect(page.getByText('Resume read.')).toBeVisible();
    expect(await sent(page)).toMatchObject({
      name: 'Name From The Resume',
      email: 'from.the.resume@example.com',
    });
    // It holds a file now: another isn't put in its place.
    expect(
      await attachTo(serviceWorker, LEVER, 'Resume/CV', 'src/resume/fixtures/sam-okoro.pdf'),
    ).toEqual({ done: false, why: 'filled' });
    expect((await sent(page))['resume']).toBe('alex-rivera.pdf');
    expect((await siteSaw(page)).submissions).toBe(0);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('gives the site a location it knows: typed with a key, and the one result that says it taken', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    // Two places hold the words; only one is them, and that one is taken.
    expect(await typeInto(serviceWorker, LEVER, 'Current location', 'Ystad, SWE')).toEqual({
      done: true,
      value: 'Ystad, SWE',
    });

    expect(await sent(page)).toEqual({
      location: 'Ystad, SWE',
      selectedLocation: '{"name":"Ystad, SWE","id":"p4"}',
    });
    await expect(page.locator('.dropdown-container')).toBeHidden();
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('takes a location out again when the site has no such place, or several and none that says it', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);

    // The site says it found nothing.
    expect(await typeInto(serviceWorker, LEVER, 'Current location', 'Atlantis')).toEqual({
      done: false,
      why: 'refused',
    });
    // The site finds three, and none is the words alone: which one is the person's call.
    const began = Date.now();
    expect(await typeInto(serviceWorker, LEVER, 'Current location', 'Portland')).toEqual({
      done: false,
      why: 'refused',
    });
    // Known as soon as the site answers, not after the whole wait for a slow lookup.
    expect(Date.now() - began).toBeLessThan(2500);
    // The same town as a place with no region or country: any of the three is a guess.
    expect(
      await typeInto(serviceWorker, LEVER, 'Current location', 'Portland', {
        city: 'Portland',
        region: '',
        country: '',
      }),
    ).toEqual({ done: false, why: 'refused' });

    expect(await sent(page)).toEqual({});
    await expect(page.getByLabel('Current location')).toHaveValue('');
  });

  test('picks the place a resume gave from the site’s own, by its town and region', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, LEVER);
    const where = { city: 'Portland', region: 'OR', country: '' };

    // "Portland, OR" is "Portland, OR, USA" to the site, the only one of its three Portlands
    // in that state: the town is typed, and that one is taken.
    expect(await typeInto(serviceWorker, LEVER, 'Current location', 'Portland, OR', where)).toEqual(
      { done: true, value: 'Portland, OR, USA' },
    );

    expect(await sent(page)).toEqual({
      location: 'Portland, OR, USA',
      selectedLocation: '{"name":"Portland, OR, USA","id":"p1"}',
    });
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('from the side panel, attaches the resume first, then fills, the profile’s words over what the site wrote from it', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, LEVER);
    await expect(runStatus(panel)).toHaveText('Ready to fill 7 of 16 fields.');
    // What goes in, before "Fill it": a row for each of the seven, by the form's question.
    const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect(proposed).toHaveCount(7);
    await expect(proposed).toContainText([
      /^Resume\/CV.*alex-rivera\.pdf$/,
      /^Full name.*Alex Rivera$/,
      /^Email.*alex\.rivera@example\.com$/,
      /^Phone.*\+1 555 0100 200$/,
      /^Current location.*Portland, OR$/,
      /^Current company.*Parcel$/,
      /^LinkedIn URL.*linkedin\.com\/in\/alex-rivera-example$/,
    ]);
    // Nothing is in the page until "Fill it".
    expect(await sent(job)).toEqual({});

    await panel.getByRole('button', { name: 'Fill it' }).click();

    // The site reads the file itself and fills the name, the email and the phone with what it
    // finds, while the run waits for the form to settle. Those were empty when the person
    // pressed "Fill it", so they're the site's reading, and the profile's go in over them: all
    // seven went in from fillfree.
    await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
    expect(await sent(job)).toEqual({
      resume: 'alex-rivera.pdf',
      name: 'Alex Rivera',
      email: 'alex.rivera@example.com',
      phone: '+1 555 0100 200',
      // The resume's "Portland, OR", picked from the site's own places, so the site has it.
      location: 'Portland, OR, USA',
      selectedLocation: '{"name":"Portland, OR, USA","id":"p1"}',
      org: 'Parcel',
      'urls[LinkedIn]': 'linkedin.com/in/alex-rivera-example',
    });
    // The log is folded to its last line while a card asks; opened, the resume comes first.
    await panel.getByRole('button', { name: /^Show all/ }).click();
    await expect(
      panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem').first(),
    ).toContainText('Attached your resume');
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});

test('the side panel beside the job’s posting goes to its form in one press', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, LEVER_POSTING);
  await serveAt(job, LEVER);
  await expect(runStatus(panel)).toHaveText(
    'This page is the job’s posting. Its form is on a page of its own.',
  );
  // "Practice Studio - Harbour Pilot" is the page's title, and its board Practice Studio's.
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Harbour Pilot');
  await expect(
    panel.getByText('On this page\u00a0· Practice Studio', { exact: true }),
  ).toBeVisible();

  await panel.getByRole('button', { name: 'Go to the application' }).click();

  await expect(job).toHaveURL(LEVER.address);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill \d+ of \d+ fields\.$/);
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('beside the job’s posting the side panel says how they fit it, and gives way to its form', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await withPilot(page);
  await answerBoards(context, LEVER_POSTED);
  const { panel, job } = await panelBeside(context, extensionId, LEVER_POSTING);
  await serveAt(job, LEVER);

  const why = panel.getByRole('region', { name: 'How you fit this job' });
  await expect(why.getByRole('heading')).toHaveText([
    'How you fit this job',
    'What fits',
    'What it asks for that your profile doesn’t show',
    'Words it uses that your profile doesn’t',
  ]);
  await expect(why).toContainText('Your roles include Deputy Harbour Pilot, its title.');
  await expect(why).toContainText('9 years in your roles; it asks for 5.');
  await expect(why).toContainText('A master’s degree.');
  await expect(why).toContainText('Worked out on this device, from your profile and the posting.');
  const score = panel.getByText(/^Fit \d+ of 100/);
  await expect(score).toBeVisible();
  const said = await score.textContent();

  await panel.getByRole('button', { name: 'Go to the application' }).click();

  // Its number stays by the job's name as the form takes the panel.
  await expect(runStatus(panel)).toHaveText(/^Ready to fill \d+ of \d+ fields\.$/);
  await expect(why).toHaveCount(0);
  await expect(score).toHaveText(said ?? '');
});
