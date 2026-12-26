import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import {
  expect,
  type BrowserContext,
  type Frame,
  type Locator,
  type Page,
  type Worker,
} from '@playwright/test';
import { BOARD_APIS } from './fixtures';

/*
 * Stand-ins for real applicant-tracking sites: pages written from scratch in the real sites'
 * shapes, served by a test under the real hostname. So
 * the manifest's own match patterns and host permissions are what's tested, and nothing reaches
 * the real site.
 */

const SITES = resolve(import.meta.dirname, 'sites');

/** A real host, the page that stands in for it, and an address on it where that page shows. */
export interface StandIn {
  origin: string;
  file: string;
  address: string;
  /** Another site's stand-in this page holds in a frame, served under its own host too. */
  embeds?: StandIn;
}

export const GREENHOUSE: StandIn = {
  origin: 'https://job-boards.greenhouse.io',
  file: 'greenhouse/application.html',
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4100',
};

/** The same employer's front page there: its jobs, with a search over them and no application. */
export const GREENHOUSE_JOBS: StandIn = {
  ...GREENHOUSE,
  file: 'greenhouse/jobs.html',
  address: 'https://job-boards.greenhouse.io/practice-studio',
};

/** Another posting on the same board, whose form has an education section as well. */
export const GREENHOUSE_EDUCATION: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4200',
};

/** Another posting on the same board, whose form asks about a time, for the story card. */
export const GREENHOUSE_STORY: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4300',
};

/** Another posting on the same board, whose form asks about a time four times. */
export const GREENHOUSE_STORIES: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4500',
};

/** Another posting on the same board, whose question on taking the lead is put another way. */
export const GREENHOUSE_LEAD: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/4600',
};

/**
 * Another posting on the same board, whose form has a question with a line written for an AI in
 * its label, and another drawn in the page's own white.
 */
export const GREENHOUSE_PLANTED: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/5000',
};

export const LEVER: StandIn = {
  origin: 'https://jobs.lever.co',
  file: 'lever/application.html',
  address: 'https://jobs.lever.co/practice-studio/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e/apply',
};

/** The same job's posting on Lever, with no form: "Apply for this job" leads to `LEVER`'s page. */
export const LEVER_POSTING: StandIn = {
  ...LEVER,
  file: 'lever/posting.html',
  address: LEVER.address.replace(/\/apply$/, ''),
};

/** That posting as Lever's board gives it, for `answerBoards`: what the page says, and asks. */
export const LEVER_POSTED = {
  'https://api.lever.co/v0/postings/practice-studio/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e': {
    description:
      '<p>Bring ships in safely, in every weather, with a crew that looks out for each other.</p>',
    lists: [
      {
        text: 'What you’ll do',
        content:
          '<li>Board inbound vessels and take them to their berths.</li>' +
          '<li>Keep the harbour’s charts and tide notes current.</li>',
      },
      {
        text: 'What you’ll need',
        content:
          '<li>At least 5 years of ship handling</li>' +
          '<li>Passage planning and tidal modelling</li>' +
          '<li>ECDIS and radar plotting</li>' +
          '<li>A master’s degree in nautical science</li>',
      },
    ],
  },
};

export const ASHBY: StandIn = {
  origin: 'https://jobs.ashbyhq.com',
  file: 'ashby/application.html',
  address:
    'https://jobs.ashbyhq.com/practice-studio/9e1f2a3b-4c5d-4e6f-8a7b-0c1d2e3f4a5b/application',
};

/** An employer's form on its own host at Recruitee, as each employer there has one. */
export const RECRUITEE: StandIn = {
  origin: 'https://practice-studio.recruitee.com',
  file: 'recruitee/application.html',
  address: 'https://practice-studio.recruitee.com/o/harbour-pilot/c/new',
};

/** An application on Workable, where a yes or no is the site's own radio buttons. */
export const WORKABLE: StandIn = {
  origin: 'https://apply.workable.com',
  file: 'workable/application.html',
  address: 'https://apply.workable.com/practice-studio/j/7C1D2E3F4A/apply/',
};

/** An employer's posting on its own host at Teamtailor, which draws its form in place. */
export const TEAMTAILOR: StandIn = {
  origin: 'https://practice-studio.teamtailor.com',
  file: 'teamtailor/posting.html',
  address: 'https://practice-studio.teamtailor.com/jobs/4100-harbour-pilot',
};

/** An employer's form on its own host at Personio, as each employer there has one. */
export const PERSONIO: StandIn = {
  origin: 'https://practice-studio.jobs.personio.com',
  file: 'personio/application.html',
  address: 'https://practice-studio.jobs.personio.com/job/4100/apply',
};

/**
 * A Workday careers site's application, a run of steps at one address. Not measured: it's built
 * from what's public, since the real site stops a visit at a bot check.
 */
export const WORKDAY: StandIn = {
  origin: 'https://practice-studio.wd3.myworkdayjobs.com',
  file: 'workday/application.html',
  address:
    'https://practice-studio.wd3.myworkdayjobs.com/en-US/careers/job/Bergen/Harbour-Pilot_R-4100/apply/applyManually',
};

/**
 * A job on linkedin.com, whose "Easy Apply" opens its application in a dialog of steps. Not
 * measured: Easy Apply is behind a sign-in.
 */
export const LINKEDIN: StandIn = {
  origin: 'https://www.linkedin.com',
  file: 'linkedin/easy-apply.html',
  address: 'https://www.linkedin.com/jobs/view/4100000000/',
};

/** Someone's own page on LinkedIn, made up. */
export const LINKEDIN_PERSON: StandIn = {
  origin: 'https://www.linkedin.com',
  file: 'linkedin/person.html',
  address: 'https://www.linkedin.com/in/ama-mensah/',
};

/**
 * An employer's own careers page, on a host fillfree has no access to, with the Greenhouse
 * stand-in in a frame from the board's host.
 */
export const EMBEDDED: StandIn = {
  origin: 'https://careers.practice-studio.example',
  file: 'employer/careers.html',
  address: 'https://careers.practice-studio.example/jobs/harbour-pilot',
  embeds: GREENHOUSE,
};

/**
 * The same employer's page with the form a tab away: hidden at first, and drawn again in a new
 * frame as its "Application" tab is pressed.
 */
export const EMBEDDED_TAB: StandIn = {
  ...EMBEDDED,
  file: 'employer/careers-tabs.html',
};

/**
 * An employer's own application form on its own site: plain HTML, with no board behind it. fillfree
 * reads it only once the person allows the site, as nothing puts its script into the page before.
 */
export const EMPLOYER_FORM: StandIn = {
  origin: 'https://careers.practice-studio.example',
  file: 'employer/apply.html',
  address: 'https://careers.practice-studio.example/jobs/harbour-pilot/apply',
};

/** Serves the stand-in for every address on its host, and any it embeds, in this page, and opens it. */
export async function openStandIn(page: Page, site: StandIn): Promise<void> {
  for (const each of [site, ...(site.embeds === undefined ? [] : [site.embeds])]) {
    const body = await readFile(resolve(SITES, each.file), 'utf8');
    await page.route(`${each.origin}/**`, (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body }),
    );
  }
  await page.goto(site.address);
}

/**
 * Serves a stand-in at its own address alone, over one already served for its whole host: a
 * posting's form at its address on the same board.
 */
export async function serveAt(page: Page, site: StandIn): Promise<void> {
  const body = await readFile(resolve(SITES, site.file), 'utf8');
  await page.route(site.address, (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body }),
  );
}

/**
 * What answers one of fillfree's own messages in the tab that's showing, whichever of its frames
 * holds fillfree's script; nothing when none answers. With an address, the message is for one
 * frame's script by name (`to`), or for every one but some (`notTo`).
 */
export const askShowingTab = (
  worker: Worker,
  type: string,
  payload: unknown = {},
  address: { to?: string; notTo?: string[] } = {},
): Promise<unknown> =>
  worker.evaluate(
    async ({ type, payload, address }) => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tab?.id === undefined) throw new Error('No tab is showing.');
      try {
        const reply: unknown = await chrome.tabs.sendMessage(tab.id, {
          fillfree: 1,
          type,
          payload,
          ...address,
        });
        return reply;
      } catch (error) {
        if (String(error).includes('Receiving end does not exist')) return undefined;
        throw error;
      }
    },
    { type, payload, address },
  );

/** What fillfree's script in the tab on `site` answers to one of fillfree's own messages. */
export const askPage = (
  worker: Worker,
  site: StandIn,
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
    { pattern: `${site.origin}/*`, type, payload },
  );

/** A question as fillfree's script reads it. */
export interface ReadField {
  id: string;
  kind: string;
  label: string;
  value: string | boolean | string[];
  required: boolean;
  options: { id?: string; label: string; value: string; chosen: boolean }[];
}

/** The page's questions as fillfree's script reads them now. */
export async function readFields(worker: Worker, site: StandIn): Promise<ReadField[]> {
  const reply = (await askPage(worker, site, 'readPage')) as { value: { fields: ReadField[] } };
  return reply.value.fields;
}

/** What happened to a fill, as fillfree's script answers. */
export type Filled = { done: true; value: string } | { done: false; why: string };

/** The question that starts with `label`, as fillfree's script reads the page now. */
async function fieldCalled(worker: Worker, site: StandIn, label: string): Promise<ReadField> {
  const fields = await readFields(worker, site);
  const field =
    fields.find((each) => each.label === label) ??
    fields.find((each) => each.label.startsWith(label));
  if (field === undefined) throw new Error(`The page has no question "${label}".`);
  return field;
}

/**
 * Asks fillfree's script to type `text` into the question labelled `label`; with a `place`, as
 * the engine sends where the person is to a list of a site's own places.
 */
export async function typeInto(
  worker: Worker,
  site: StandIn,
  label: string,
  text: string,
  place?: { city: string; region: string; country: string },
): Promise<Filled> {
  const field = await fieldCalled(worker, site, label);
  const reply = (await askPage(worker, site, 'fillField', {
    id: field.id,
    fit: { kind: 'text', text, sure: true, ...(place === undefined ? {} : { place }) },
  })) as { value: Filled };
  return reply.value;
}

/**
 * The choices fillfree's script finds for the question labelled `label`: its options as read, or
 * for a custom list that holds none until it's opened, the ones it shows when the script opens it.
 */
export async function readChoices(
  worker: Worker,
  site: StandIn,
  label: string,
): Promise<ReadField['options']> {
  const field = await fieldCalled(worker, site, label);
  const reply = (await askPage(worker, site, 'readChoices', { id: field.id })) as {
    value: { options: ReadField['options'] };
  };
  return reply.value.options;
}

/** Asks fillfree's script to choose the option called `choice` for the question labelled `label`. */
export async function chooseIn(
  worker: Worker,
  site: StandIn,
  label: string,
  choice: string,
): Promise<Filled> {
  const field = await fieldCalled(worker, site, label);
  const options = field.options.length > 0 ? field.options : await readChoices(worker, site, label);
  const option = options.find((each) => each.label === choice);
  if (option === undefined) throw new Error(`"${label}" has no choice "${choice}".`);
  const reply = (await askPage(worker, site, 'fillField', {
    id: field.id,
    fit: { kind: 'option', option, sure: true },
  })) as { value: Filled };
  return reply.value;
}

/**
 * Asks fillfree's script to attach the file at `path` to the question labelled `label`, as its
 * name, its media type and its bytes in base64.
 */
export async function attachTo(
  worker: Worker,
  site: StandIn,
  label: string,
  path: string,
  type = 'application/pdf',
): Promise<Filled> {
  const field = await fieldCalled(worker, site, label);
  const data = (await readFile(path)).toString('base64');
  const reply = (await askPage(worker, site, 'attachFile', {
    id: field.id,
    file: { name: basename(path), type, data },
  })) as { value: Filled };
  return reply.value;
}

/** What the stand-in's own script saw: every submit, and each field's value in the site's own state. */
export const siteSaw = (
  page: Page | Frame,
): Promise<{ submissions: number; state: Record<string, string> }> =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          practiceStudio: { submissions: number; state: Record<string, string> };
        }
      ).practiceStudio,
  );

/**
 * fillfree's side panel at a side panel's width, with the stand-in showing in the same window: the
 * tab opened last is the one showing, so it's the one the panel is beside, as in a browser.
 */
export async function panelBeside(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
): Promise<{ panel: Page; job: Page }> {
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 380, height: 800 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await context.newPage();
  await openStandIn(job, site);
  return { panel, job };
}

/** The card the side panel asks a question in. */
export const cardIn = (panel: Page) => panel.getByRole('region', { name: /^One for you/ });

/**
 * The day a number of days on, in the page's own time, as a date picker writes it: 01/15/2027.
 * Read in the page, so a test that sets the browser's time zone gets the day there.
 */
export const daysOn = (page: Page, days: number): Promise<string> =>
  page.evaluate((ahead) => {
    const at = new Date();
    at.setDate(at.getDate() + ahead);
    const pad = (number: number) => String(number).padStart(2, '0');
    return `${pad(at.getMonth() + 1)}/${pad(at.getDate())}/${String(at.getFullYear())}`;
  }, days);

/** Whether fillfree's layer is on the page, ringing its fields: a bare div at its end, its root closed. */
export const ringed = (job: Page) =>
  job.evaluate(() => {
    const last = document.body.lastElementChild;
    return (
      last?.tagName === 'DIV' &&
      last.attributes.length === 0 &&
      last.childNodes.length === 0 &&
      last.shadowRoot === null
    );
  });

/**
 * The side panel's own status line, what a run is doing. A card with "Say it" has a status of its
 * own under its box, for what it hears; the panel's comes first. Over it, once the job's in their
 * applications (as a fill keeps it), the line that says so is a status too.
 */
export const runStatus = (panel: Page | Locator) =>
  panel.getByRole('status').filter({ hasNotText: 'In your applications' }).first();

/**
 * The way past an application's capture card (a story or a tap card, SPEC 4.14) that someone
 * who'd rather type it takes, where it's a button: beside a tap card's "Write it".
 */
const typeItMyself = (panel: Page) =>
  cardIn(panel).getByRole('button', { name: 'I’ll type it myself' });

/**
 * Passes the capture card the panel asks now to its question's own card, as someone who'd rather
 * type it does: "I'll type it myself" beside a tap card's "Write it", or in a story card's menu at
 * the end of its title line. A card that's neither is left as it is.
 */
export async function toItsOwnCard(panel: Page): Promise<void> {
  const typeIt = typeItMyself(panel);
  const more = cardIn(panel).getByRole('button', { name: 'More for this question' });
  if (await typeIt.isVisible()) {
    await typeIt.click();
    await expect(typeIt).toHaveCount(0);
  } else if (await more.isVisible()) {
    await more.click();
    await expect(panel.getByRole('menu')).toBeVisible();
    const item = panel.getByRole('menuitem', { name: 'I’ll type it myself' });
    if ((await item.count()) === 0) await panel.keyboard.press('Escape');
    else {
      await item.click();
      await expect(more).toHaveCount(0);
    }
    await expect(panel.getByRole('menu')).toHaveCount(0);
  }
}

/** Skips the question the panel asks now, past its capture card first where it has one. */
export async function skipCard(panel: Page): Promise<void> {
  await toItsOwnCard(panel);
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
}

/**
 * Skips each card in turn until the panel asks `question`. Each card is read once and, once
 * skipped, waited on to go, so a card still showing is never pressed twice and the one asked for
 * is never skipped while it renders. Where the cards run out first, it fails naming the question.
 */
export async function skipTo(panel: Page, question: string): Promise<void> {
  const heading = cardIn(panel).getByRole('heading');
  for (;;) {
    await expect(heading, `a card still to come asks “${question}”`).toBeVisible();
    const asked = await heading.textContent();
    if (asked === question) return;
    await skipCard(panel);
    // Its heading's words gone: another card's, or none where it was the last.
    await expect.poll(() => heading.allTextContents()).not.toEqual([asked ?? '']);
  }
}

/**
 * Skips each card in turn until the panel asks no more and lists what's left for the page. Says
 * how many it skipped. A list is read before its card shows, so each press is followed by a wait
 * for the next card or for the list. A capture card is passed to its question's own card, which
 * is then skipped: one question, one skip.
 */
export async function skipEvery(panel: Page): Promise<number> {
  const skip = panel.getByRole('button', { name: 'Skip' });
  const typeIt = typeItMyself(panel);
  const left = panel.getByRole('region', { name: 'Still to do on the page' });
  let skipped = 0;
  for (;;) {
    await expect(skip.or(typeIt).or(left)).toBeVisible();
    if (await left.isVisible()) return skipped;
    await skipCard(panel);
    skipped += 1;
  }
}

/**
 * The applications Settings' "Usage" lists, each with the requests made for it in the usage log,
 * the one worked on last first (SPEC 4.14's request budget), opened in `page`.
 */
export async function applicationsWorkedOn(page: Page, extensionId: string): Promise<Locator> {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  return page
    .getByRole('region', { name: 'Usage' })
    .getByRole('list', { name: 'Applications fillfree worked on' })
    .getByRole('listitem');
}

/**
 * Answers the job boards' public APIs as the stand-ins' employer's board would, an answer an
 * address; any other stays "Not Found", as every test has it (`BOARD_APIS` in fixtures.ts).
 */
export async function answerBoards(
  context: BrowserContext,
  answers: Record<string, unknown>,
): Promise<void> {
  await context.route(BOARD_APIS, async (route) => {
    const answer = answers[route.request().url()];
    if (answer === undefined) await route.fallback();
    else await route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) });
  });
}

/**
 * The Greenhouse stand-in's open questions, each in a box of its own, as its page asks them, with
 * the one job whose page alone asks it where it has one (its section's `data-posting`).
 */
const OPEN_QUESTIONS: readonly (readonly [number, string, number?])[] = [
  [4107, 'Tell us about a time you took the lead on a crossing.', 4500],
  [4108, 'Tell us about a time you disagreed with a crew mate.', 4500],
  [4109, 'Tell us about a time something went wrong on a crossing.', 4500],
  [4110, 'Tell us about a time you helped someone new find their feet.', 4500],
  [4111, 'Tell us about a time you took charge of a crew.', 4600],
  [4106, 'Tell us about a time you took the lead on a crossing.', 4300],
  [4105, 'What draws you to working on the water?'],
  [4112, 'Which of our crossings would you most like to work on, and why?', 4700],
];

/** The Greenhouse stand-in's lists of the employer's own, with their choices, each one job's. */
const LISTS: readonly (readonly [number, string, readonly string[], number])[] = [
  [4113, 'Which of our harbours would you work from?', ['Harbourside', 'Old Town'], 4800],
  [4114, 'Do you hold a boatmaster’s licence?', ['Yes', 'No'], 4800],
  [
    4115,
    'How many years of experience do you have in this type of role?',
    ['Less than 3 years', '3-5 years', '6+ years'],
    4900,
  ],
];

/**
 * The questions the stand-in's page asks for a job, its open ones and its own lists, as
 * Greenhouse's API gives a job's: so its board says what its page asks, as Greenhouse's does, and
 * what the queue asks before it starts is read from it.
 */
export const standInQuestions = (job: number) => [
  ...OPEN_QUESTIONS.filter(([, , only]) => only === undefined || only === job).map(
    ([id, label]) => ({
      label,
      required: true,
      fields: [{ name: `question_${String(id)}`, type: 'textarea', values: [] }],
    }),
  ),
  ...LISTS.filter(([, , , only]) => only === job).map(([id, label, choices]) => ({
    label,
    required: true,
    fields: [
      {
        name: `question_${String(id)}`,
        type: 'multi_value_single_select',
        values: choices.map((choice, value) => ({ label: choice, value })),
      },
    ],
  })),
];

/**
 * Answers the board's API for each of the stand-in employer's jobs with the open questions its page
 * asks, under any answer a test gives (`answerBoards`), which it routes after this.
 */
export async function answerStandInBoard(context: BrowserContext): Promise<void> {
  await context.route(BOARD_APIS, async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    const job = /^\/v1\/boards\/practice-studio\/jobs\/(\d+)$/u.exec(pathname)?.[1];
    if (job !== undefined && searchParams.get('questions') === 'true') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ questions: standInQuestions(Number(job)) }),
      });
    } else {
      await route.fallback();
    }
  });
}
