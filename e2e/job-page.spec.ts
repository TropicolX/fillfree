import type { Page, Route, Worker } from '@playwright/test';
import { expect, test } from './fixtures';
import { findTraces } from './page-traces';

/*
 * fillfree's script on an application page (SPEC 2.6): it reads the
 * form for fillfree's own pages, fills the fields they ask it to, and leaves nothing of itself
 * behind. The page here is served under
 * a real applicant-tracking hostname by the test, so the manifest's match list is what puts the
 * script there; nothing reaches the real site.
 */

const BOARD = 'https://job-boards.greenhouse.io';

/** A small application form in that board's shapes. */
const APPLICATION = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Job Application for Harbour Pilot at Practice Studio</title></head>
  <body>
    <h1>Harbour Pilot</h1>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="email">Email*</label>
      <input id="email" type="text" aria-required="true" />
      <label id="country-label" for="country">Country*</label>
      <input id="country" role="combobox" type="text" aria-autocomplete="list"
        aria-expanded="false" aria-haspopup="true" aria-labelledby="country-label" />
      <!-- Beside each list, for the browser's own validation: not a question. -->
      <input required tabindex="-1" aria-hidden="true"
        style="position: absolute; width: 0; height: 0; opacity: 0" />
      <label for="resume">Resume/CV*</label>
      <input id="resume" type="file" accept=".pdf,.doc,.docx,.txt,.rtf" />
      <label for="question_1">What draws you to working on the water?</label>
      <textarea id="question_1"></textarea>
      <button type="submit">Submit application</button>
    </form>
  </body>
</html>`;

/** Opens the application at its address on the board, served by the test. */
async function openApplication(page: Page): Promise<void> {
  await page.route(`${BOARD}/**`, (route: Route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: APPLICATION }),
  );
  await page.goto(`${BOARD}/practice-studio/jobs/4100`);
}

/** What the script in the tab at `pattern` answers to one of fillfree's own messages. */
const ask = (
  worker: Worker,
  pattern: string,
  type: string,
  payload: unknown = {},
): Promise<unknown> =>
  worker.evaluate(
    async ({ pattern, type, payload }) => {
      const [tab] = await chrome.tabs.query({ url: pattern });
      if (tab?.id === undefined) throw new Error(`No tab is open at ${pattern}.`);
      const reply: unknown = await chrome.tabs.sendMessage(tab.id, { fillfree: 1, type, payload });
      return reply;
    },
    { pattern, type, payload },
  );

/** The page's questions as the script reads them, each with the ID a fill names it by. */
async function readFields(worker: Worker): Promise<{ id: string; label: string }[]> {
  const reply = (await ask(worker, `${BOARD}/*`, 'readPage')) as {
    value: { fields: { id: string; label: string }[] };
  };
  return reply.value.fields;
}

/** Asks the script to type `text` into the question labelled `label`. */
async function fillField(worker: Worker, label: string, text: string): Promise<unknown> {
  const field = (await readFields(worker)).find((each) => each.label === label);
  if (field === undefined) throw new Error(`The page has no question "${label}".`);
  return ask(worker, `${BOARD}/*`, 'fillField', {
    id: field.id,
    fit: { kind: 'text', text, sure: true },
  });
}

test('on an application page, reads the form for fillfree’s own pages, in the order a person sees it', async ({
  page,
  serviceWorker,
}) => {
  await openApplication(page);

  const reply = (await ask(serviceWorker, `${BOARD}/*`, 'readPage')) as {
    ok: boolean;
    value: { title: string; fields: { kind: string; label: string; required: boolean }[] };
  };

  expect(reply.ok).toBe(true);
  expect(reply.value.title).toBe('Job Application for Harbour Pilot at Practice Studio');
  // Five questions: the hidden input beside the list, there for validation, isn't one.
  expect(reply.value.fields.map(({ kind, label }) => [kind, label])).toEqual([
    ['text', 'First Name'],
    ['text', 'Email'],
    ['combobox', 'Country'],
    ['file', 'Resume/CV'],
    ['longText', 'What draws you to working on the water?'],
  ]);
  expect(reply.value.fields.map(({ required }) => required)).toEqual([
    true,
    true,
    true,
    true,
    false,
  ]);
});

test('reading the page leaves no trace of fillfree on it', async ({ page, serviceWorker }) => {
  await openApplication(page);
  const before = await page.content();
  await ask(serviceWorker, `${BOARD}/*`, 'readPage');

  expect(await page.evaluate(findTraces)).toEqual([]);
  // Nothing was added, changed or removed: the page's markup is as it was served.
  expect(await page.content()).toBe(before);
});

test('fills a field when fillfree’s own pages ask, as typing would, and never over the person’s own words', async ({
  page,
  serviceWorker,
}) => {
  await openApplication(page);
  const before = await page.content();
  // The site's own script hears a fill as it hears typing: on the field, and nowhere else.
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.defineProperty(window, 'heardOnTheForm', { value: heard });
    for (const type of ['input', 'change']) {
      document.addEventListener(type, (event) => {
        heard.push(`${type} on ${(event.target as Element).id}`);
      });
    }
  });

  expect(await fillField(serviceWorker, 'First Name', 'Linnea')).toEqual({
    ok: true,
    value: { done: true, value: 'Linnea' },
  });
  await expect(page.getByLabel('First Name')).toHaveValue('Linnea');
  expect(
    await page.evaluate(() => (window as unknown as { heardOnTheForm: string[] }).heardOnTheForm),
  ).toEqual(['input on first_name', 'change on first_name']);

  // The person starts on the next question themselves: what they typed stays.
  await page.getByLabel('Email').fill('linnea@');
  expect(await fillField(serviceWorker, 'Email', 'linnea@example.com')).toEqual({
    ok: true,
    value: { done: false, why: 'filled' },
  });
  await expect(page.getByLabel('Email')).toHaveValue('linnea@');

  // Still nothing of fillfree's on the page: only the field's value changed, which isn't markup.
  expect(await page.evaluate(findTraces)).toEqual([]);
  expect(await page.content()).toBe(before);
});

test('says nothing to the page’s own scripts, as it starts or as it answers', async ({
  page,
  serviceWorker,
}) => {
  const id = new URL(serviceWorker.url()).host;
  // A site's own script, there before fillfree's. It hears every message to its window, and
  // listens for the events the framework fillfree is built with sends under an extension's ID,
  // which a site that knows the ID could wait for.
  await page.addInitScript(
    (names) => {
      const heard: string[] = [];
      Object.defineProperty(window, 'heardFromAnExtension', { value: heard });
      window.addEventListener('message', (event) => {
        heard.push(`message: ${JSON.stringify(event.data)}`);
      });
      for (const name of names) {
        for (const target of [window, document]) {
          target.addEventListener(name, () => heard.push(`event: ${name}`), true);
        }
      }
    },
    [`${id}:job-page:wxt:content-script-started`, `${id}:job-page:wxt:locationchange`],
  );
  await openApplication(page);
  await fillField(serviceWorker, 'First Name', 'Linnea');

  // A message to the window arrives a moment after it's posted.
  await page.evaluate(() => new Promise((later) => setTimeout(later, 50)));
  expect(
    await page.evaluate(
      () => (window as unknown as { heardFromAnExtension: string[] }).heardFromAnExtension,
    ),
  ).toEqual([]);
});

test('answers nothing but what it knows, and isn’t on pages that aren’t application pages', async ({
  page,
  serviceWorker,
}) => {
  await openApplication(page);
  // A message that isn't one of its own gets no answer at all: not even a refusal to learn from.
  expect(await ask(serviceWorker, `${BOARD}/*`, 'somethingElse')).toBeUndefined();

  // Another site, even one fillfree may fetch from: no script is there to answer.
  await page.goto('/');
  await expect(ask(serviceWorker, 'http://127.0.0.1/*', 'readPage')).rejects.toThrow(
    /Receiving end does not exist|No tab is open/,
  );
});
