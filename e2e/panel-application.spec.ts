import { expect, test } from './fixtures';
import { spills } from './gallery';
import { countsToday, readStore } from './storage';
import { beside, BOARD, card, JOB, SPONSORSHIP, WHY, withResume } from './panel-page';
import { answerBoards, GREENHOUSE, panelBeside, runStatus } from './sites';

/*
 * The side panel beside an application page (SPEC 4.7): it reads the form
 * through fillfree's script there, says what it can fill, and fills it when the person says. The
 * page is served by the test under a real applicant-tracking hostname; nothing reaches the real
 * site, and nothing is ever submitted.
 */

/** A page that draws its form a moment after it loads, as a board built in the browser does. */
const SLOW_FORM = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Job Application for ${JOB} at Practice Studio</title></head>
  <body>
    <div id="form"></div>
    <script>
      setTimeout(() => {
        document.getElementById('form').innerHTML =
          '<label for="first_name">First Name</label><input id="first_name" />';
      }, 1200);
    </script>
  </body>
</html>`;

test('beside an application, says what it can fill, fills it on “Fill it”, then asks what’s left, a card a question', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);

  // The job, by the page's title without the board's words before it: its posting isn't read
  // here, so the company isn't known to take off.
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(JOB);
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
  await expect(card(panel)).toHaveCount(0);
  // What goes in, before "Fill it": a row for each of the five, by the form's question.
  const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
  await expect(proposed).toHaveCount(5);
  await expect(proposed).toContainText([
    /^First Name.*Alex$/,
    /^Last Name.*Rivera$/,
    /^Email.*alex\.rivera@example\.com$/,
    /^Phone/,
    /^Resume\/CV.*alex-rivera\.pdf$/,
  ]);
  // Nothing is in the page until "Fill it".
  await expect(job.getByLabel('First Name')).toHaveValue('');

  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');
  await expect(panel.getByRole('region', { name: 'What goes in' })).toHaveCount(0);
  // On the page itself: the resume's own file, attached before anything was typed, then the
  // person's details, and nothing where fillfree has no answer.
  expect(
    await job
      .locator('#resume')
      .evaluate((input: HTMLInputElement) => [...(input.files ?? [])].map(({ name }) => name)),
  ).toEqual(['alex-rivera.pdf']);
  await expect(job.getByLabel('First Name')).toHaveValue('Alex');
  await expect(job.getByLabel('Last Name')).toHaveValue('Rivera');
  await expect(job.getByLabel('Email')).toHaveValue('alex.rivera@example.com');
  await expect(job.getByLabel('Phone')).not.toHaveValue('');
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('');
  await expect(job.getByLabel(WHY)).toHaveValue('');
  // The button is gone with nothing left for it to do, and focus is on the page's name.
  await expect(panel.getByRole('button', { name: 'Fill it' })).toHaveCount(0);
  await expect(panel.getByRole('heading', { level: 1 })).toBeFocused();

  // What's left is asked, the first question first: in the form's own words, answered with the
  // form's own choices, and why it's theirs.
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  // Said before it's answered: why it's theirs, and that the answer is kept.
  await expect(card(panel)).toContainText(
    'fillfree never guesses this. Your answer is saved for next time.',
  );
  await expect(card(panel).getByRole('group').getByRole('button')).toHaveText(['Yes', 'No']);
  await card(panel).getByRole('button', { name: 'No' }).click();

  // The answer is in the form, the count has dropped, and the next question has the card and focus.
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('0');
  await expect(runStatus(panel)).toHaveText('Filled 6 of 7 fields. 1 left for you.');
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);
  await expect(card(panel).getByRole('heading')).toBeFocused();
  // Words are typed in the card, and go in when the person says. Over the empty box the main
  // button asks a few questions instead, and "Fill it in" comes with the first word typed.
  const fillIn = card(panel).getByRole('button', { name: 'Fill it in' });
  await expect(card(panel).getByRole('button', { name: 'Ask me a few questions' })).toBeVisible();
  await expect(fillIn).toHaveCount(0);
  await expect(job.getByLabel(WHY)).toHaveValue('');
  await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
  await fillIn.click();

  await expect(job.getByLabel(WHY)).toHaveValue('The tides, mostly.');
  await expect(runStatus(panel)).toHaveText('Filled all 7 fields. Check it before you go on.');
  await expect(card(panel)).toHaveCount(0);
  await expect(panel.getByRole('heading', { name: 'Still to do on the page' })).toHaveCount(0);
  await expect(panel.getByRole('heading', { level: 1 })).toBeFocused();
  // What it did, in the log's words, the person's answers by their questions.
  await expect(
    panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
  ).toContainText([
    'Attached your resume',
    'Filled your name',
    `Filled in “${SPONSORSHIP}”`,
    `Filled in “${WHY}”`,
  ]);
  // Each answer is kept under its question, in their own words, for the next form that asks it.
  const kept = await Promise.all(
    ((await readStore(page, 'fillfree', 'bank')) as string[]).map(
      (key) =>
        readStore(page, 'fillfree', 'bank', key) as Promise<{ question?: string; words: string }>,
    ),
  );
  expect(
    kept
      .filter(({ question }) => question !== undefined)
      .map(({ question, words }) => [question, words])
      .sort(),
  ).toEqual(
    [
      [SPONSORSHIP, 'No'],
      [WHY, 'The tides, mostly.'],
    ].sort(),
  );
  // Nothing was submitted: the page is where it was.
  expect(job.url()).toBe(`${BOARD}/practice-studio/jobs/4100`);
});

test('leaves alone what the person typed before pressing “Fill it”', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
  // They type a name of their own after the panel has read the page.
  await job.getByLabel('First Name').fill('Lex');

  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText('Filled 4 of 7 fields. 2 left for you.');
  await expect(job.getByLabel('First Name')).toHaveValue('Lex');
  await expect(job.getByLabel('Last Name')).toHaveValue('Rivera');
});

test('“Stop” takes the place of “Dashboard” while it fills, and “Fill the rest” carries on', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  // The third field's fill is held until the test lets it go, so the run is still on, and the
  // test knows when that fill has begun: "Stop" pressed between two fields ends the run a field
  // sooner (measured: pressed in the pause after the second, it stopped at two).
  const { panel, job } = await beside(context, extensionId, {
    before: (opening) =>
      opening.addInitScript(() => {
        const send = chrome.tabs.sendMessage.bind(chrome.tabs) as (...args: unknown[]) => unknown;
        const held = Promise.withResolvers<undefined>();
        const run = { thirdBegun: false, letGo: held.resolve };
        Object.assign(window, { run });
        let fills = 0;
        chrome.tabs.sendMessage = ((...args: unknown[]) => {
          const third = (args[1] as { type?: string }).type === 'fillField' && (fills += 1) === 3;
          if (!third) return send(...args);
          run.thirdBegun = true;
          return held.promise.then(() => send(...args));
        }) as typeof chrome.tabs.sendMessage;
      }),
  });
  interface Held {
    run: { thirdBegun: boolean; letGo: () => void };
  }
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');

  await panel.getByRole('button', { name: 'Fill it' }).click();

  const stop = panel.getByRole('banner').getByRole('button', { name: 'Stop' });
  await expect(stop).toBeFocused();
  await expect(panel.getByRole('banner').getByRole('button', { name: 'Dashboard' })).toHaveCount(0);
  await expect(runStatus(panel)).toHaveText('Filling the form.');
  await panel.waitForFunction(() => (window as unknown as Held).run.thirdBegun);
  await expect(job.getByLabel('Last Name')).toHaveValue('Rivera');

  await stop.click();
  await panel.evaluate(() => {
    (window as unknown as Held).run.letGo();
  });

  // The field under way is finished; the next isn't started.
  // The resume and three fields: the fill held open was the third.
  await expect(runStatus(panel)).toHaveText('Stopped after 4 of 7 fields.');
  await expect(job.getByLabel('Email')).toHaveValue('alex.rivera@example.com');
  await expect(job.getByLabel('Phone')).toHaveValue('');
  const rest = panel.getByRole('button', { name: 'Fill the rest' });
  await expect(rest).toBeFocused();
  await expect(panel.getByRole('banner').getByRole('button', { name: 'Dashboard' })).toBeVisible();

  await rest.click();
  await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');
  await expect(job.getByLabel('Phone')).not.toHaveValue('');
});

test('a form that asks only what fillfree never answers is all the person’s: asked, and listed once skipped', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/questions',
  });

  await expect(runStatus(panel)).toHaveText('Nothing here fillfree can fill. 2 left for you.');
  // No run to offer or to follow.
  await expect(panel.getByRole('button', { name: 'Fill it' })).toHaveCount(0);
  await expect(panel.getByRole('list', { name: 'The form’s sections' })).toHaveCount(0);

  // Each is asked, and "Skip" leaves it for the page: nothing is listed while a card asks.
  const left = panel.getByRole('region', { name: 'Still to do on the page' });
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await expect(left).toHaveCount(0);
  await card(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(card(panel).getByRole('heading')).toHaveText(WHY);
  await card(panel).getByRole('button', { name: 'Skip' }).click();

  // Then what's left, each by its own question, with why it's theirs, and nothing changed.
  await expect(card(panel)).toHaveCount(0);
  await expect(left.getByRole('listitem')).toHaveText([
    new RegExp(`^${SPONSORSHIP.replace('?', '\\?')}fillfree never guesses this\\.$`),
    new RegExp(`^${WHY.replace('?', '\\?')}Yours to answer\\.$`),
  ]);
  await expect(runStatus(panel)).toHaveText('Nothing here fillfree can fill. 2 left for you.');
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('');

  // And a way to be asked again, from the first.
  await left.getByRole('button', { name: 'Ask me again' }).click();
  await expect(card(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await expect(left).toHaveCount(0);
});

test('a question an earlier form asked is put in with what was answered then, shown first and only at “Fill it”', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/questions',
  });
  // The first form to ask: answered on its cards, which keep each answer.
  await card(panel).getByRole('button', { name: 'No' }).click();
  await card(panel).getByRole('textbox', { name: WHY }).fill('The tides, mostly.');
  await card(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue('The tides, mostly.');

  // Another job's form asks the same two: both are shown in what goes in as their answers from
  // the form before, and nothing is put in until "Fill it". The page is as it loaded.
  await job.goto(`${BOARD}/practice-studio/jobs/4101/questions`);
  await expect(runStatus(panel)).toHaveText('Ready to fill 2 of 2 fields.');
  const goesIn = panel.getByRole('region', { name: 'What goes in' });
  await expect(goesIn.getByRole('listitem')).toHaveCount(2);
  await expect(
    goesIn.getByRole('group', { name: 'From your answers on earlier forms' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(card(panel)).toHaveCount(0);
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('');
  await expect(job.getByLabel(WHY)).toHaveValue('');

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(job.getByLabel(SPONSORSHIP)).toHaveValue('0');
  await expect(job.getByLabel(WHY)).toHaveValue('The tides, mostly.');
  await expect(card(panel)).toHaveCount(0);
});

test('with no resume read, says there’s nothing to fill it with, and leads to the resume step', async ({
  context,
  extensionId,
}) => {
  const { panel } = await beside(context, extensionId);

  await expect(runStatus(panel)).toHaveText('Nothing to fill this with yet.');
  const opened = context.waitForEvent('page');
  await panel.getByRole('button', { name: 'Add your resume' }).click();
  expect((await opened).url()).toBe(`chrome-extension://${extensionId}/onboarding.html#/resume`);
});

test('on a job’s page with no form yet, says so, and reads the application once it’s open', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/posting',
  });

  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(JOB);
  await expect(runStatus(panel)).toHaveText(
    'No form on this page yet. Open the application itself and fillfree will read it.',
  );

  // They follow the page's own link to the application: the panel reads it without being asked.
  await job.getByRole('link', { name: 'Apply' }).click();
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
});

test('while a job’s page loads, waits for it, then for its form, and says nothing else', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel, job } = await beside(context, extensionId);
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
  // Everything the panel says from here on, as it says it.
  await panel.evaluate(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => {
      const now = document.querySelector('main')?.innerText.trim() ?? '';
      if (now !== '' && said.at(-1) !== now) said.push(now);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  // A page slow to come, whose form is drawn after it has.
  const address = `${BOARD}/practice-studio/jobs/4300`;
  const answer = Promise.withResolvers<undefined>();
  await context.route(address, async (route) => {
    await answer.promise;
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: SLOW_FORM });
  });
  await job.evaluate((to) => {
    const link = document.createElement('a');
    link.href = to;
    link.target = '_blank';
    link.textContent = 'The next job';
    document.body.append(link);
  }, address);
  await job.getByRole('link', { name: 'The next job' }).click();
  await expect(panel.getByText('Waiting for this page to load')).toBeVisible();
  answer.resolve(undefined);

  await expect(panel.getByText('Waiting for the form to load')).toBeVisible();
  await expect(runStatus(panel)).toHaveText('Ready to fill 1 of 1 field.');
  const said = await panel.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said.filter((words) => /can’t read|No form on this page|open a job/.test(words))).toEqual(
    [],
  );
});

test('a page that was open before fillfree says so, and “Load it again” asks where it’s typed in', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  // As for a tab opened before fillfree was installed: nothing there answers, until it loads again.
  const { panel, job } = await beside(context, extensionId, {
    before: (opening) =>
      opening.addInitScript(() => {
        const send = chrome.tabs.sendMessage.bind(chrome.tabs) as (...args: unknown[]) => unknown;
        const reload = chrome.tabs.reload.bind(chrome.tabs) as (...args: unknown[]) => unknown;
        let there = false;
        chrome.tabs.sendMessage = ((...args: unknown[]) =>
          there
            ? send(...args)
            : Promise.reject(
                new Error('Could not establish connection. Receiving end does not exist.'),
              )) as typeof chrome.tabs.sendMessage;
        chrome.tabs.reload = ((...args: unknown[]) => {
          there = true;
          return reload(...args);
        }) as typeof chrome.tabs.reload;
      }),
  });

  const alert = panel.getByRole('alert');
  await expect(alert).toContainText('fillfree can’t read this page yet.');
  await job.getByLabel('First Name').fill('Lex');

  await panel.getByRole('button', { name: 'Load it again' }).click();
  const asked = panel.getByRole('dialog', { name: 'Load this page again?' });
  await expect(asked).toContainText('What you’ve put into it will be cleared.');
  await asked.getByRole('button', { name: 'Not now' }).click();
  await expect(asked).toHaveCount(0);
  await expect(job.getByLabel('First Name')).toHaveValue('Lex');

  await panel.getByRole('button', { name: 'Load it again' }).click();
  await asked.getByRole('button', { name: 'Load it again' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
  // As the panel said it would be: the page loaded afresh.
  await expect(job.getByLabel('First Name')).toHaveValue('');
});

test('when the page’s answer isn’t what fillfree expects, says so, and “Try again” reads it', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  const { panel } = await beside(context, extensionId, {
    before: (opening) =>
      opening.addInitScript(() => {
        const send = chrome.tabs.sendMessage.bind(chrome.tabs) as (...args: unknown[]) => unknown;
        chrome.tabs.sendMessage = ((...args: unknown[]) =>
          (window as unknown as { pageAnswers?: boolean }).pageAnswers === true
            ? send(...args)
            : Promise.resolve({ ok: true, value: { title: 4 } })) as typeof chrome.tabs.sendMessage;
      }),
  });

  const alert = panel.getByRole('alert');
  await expect(alert).toContainText('fillfree couldn’t read this page.');
  // Its code under it, and "Report it" opens the report on the dashboard: the panel has none.
  const report = panel.getByRole('link', { name: 'Report it' });
  await expect(report.locator('..')).toHaveText('E301 · Report it');
  await expect(report).toHaveAttribute(
    'href',
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E301&step=form`,
  );
  // Shown, it's in the day's totals by its code; the page is on no site fillfree knows by name.
  // (Setup's counts are there too, from the resume given first.)
  await expect
    .poll(async () =>
      Object.entries(await countsToday(panel)).filter(([name]) => name.startsWith('error ')),
    )
    .toEqual([['error E301', 1]]);
  await panel.evaluate(() => {
    (window as unknown as { pageAnswers?: boolean }).pageAnswers = true;
  });
  await panel.getByRole('button', { name: 'Try again' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
});

test('names the job without its company, the company over it, where the board’s posting names it', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  // Practice Studio's posting as its board gives it, in words that name the company, as
  // fillfree finds a company's name.
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
      content: '&lt;p&gt;At Practice Studio we keep 12 islands connected all year.&lt;/p&gt;',
    },
  });
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.setViewportSize({ width: 320, height: 900 });

  // "Job Application for Harbour Pilot at Practice Studio" is the page's title.
  const heading = panel.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Harbour Pilot');
  await expect(
    panel.getByText('On this page\u00a0· Practice Studio', { exact: true }),
  ).toBeVisible();
  // One line, at the panel's narrowest.
  const lines = await heading.evaluate((element) => {
    const words = document.createRange();
    words.selectNodeContents(element);
    return words.getClientRects().length;
  });
  expect(lines).toBe(1);
});

test('beside any other page, it’s the way to start, as before', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel } = await beside(context, extensionId);
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(JOB);

  // The person goes to another tab, one that isn't an application.
  await page.goto('/');
  await page.bringToFront();
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
});

for (const width of [320, 380, 600]) {
  test(`the application fits the panel at ${String(width)}px, before and after a run`, async ({
    context,
    page,
    extensionId,
  }) => {
    await withResume(page, extensionId);
    const { panel } = await beside(context, extensionId, { width });
    await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 7 fields.');
    expect(await spills(panel.locator('body'))).toEqual([]);
    const fill = await panel.getByRole('button', { name: 'Fill it' }).boundingBox();
    expect(fill?.height).toBeGreaterThanOrEqual(44);

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText('Filled 5 of 7 fields. 2 left for you.');
    expect(await spills(panel.locator('body'))).toEqual([]);
  });
}
