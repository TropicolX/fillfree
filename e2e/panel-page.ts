import type { BrowserContext, Page } from '@playwright/test';
import { giveResume, putSetting } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * The pages the side panel's end-to-end specs open it beside, and the ways they open it: an
 * application form in a Greenhouse board's shapes, served by the test
 * under that board's real hostname. Nothing reaches the real site, and nothing is ever submitted.
 */

export const BOARD = 'https://job-boards.greenhouse.io';
const TITLE = 'Job Application for Harbour Pilot at Practice Studio';
/** The job the panel's heading names, from that title. */
export const JOB = 'Harbour Pilot';
export const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
export const WHY = 'What draws you to working on the water?';

/** A small application form in that board's shapes. */
export const APPLICATION = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <h1>Harbour Pilot</h1>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="last_name">Last Name*</label>
      <input id="last_name" type="text" aria-required="true" />
      <label for="email">Email*</label>
      <input id="email" type="text" aria-required="true" />
      <label for="phone">Phone</label>
      <input id="phone" type="tel" />
      <label for="resume">Resume/CV*</label>
      <input id="resume" type="file" accept=".pdf,.doc,.docx,.txt,.rtf" />
      <label for="question_1">${SPONSORSHIP}</label>
      <select id="question_1">
        <option value="">Select...</option><option value="1">Yes</option><option value="0">No</option>
      </select>
      <label for="question_2">${WHY}</label>
      <textarea id="question_2"></textarea>
      <button type="submit">Submit application</button>
    </form>
  </body>
</html>`;

/** An application that asks only what fillfree never answers by itself. */
export const QUESTIONS_ONLY = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="question_1">${SPONSORSHIP}</label>
      <select id="question_1">
        <option value="">Select...</option><option value="1">Yes</option><option value="0">No</option>
      </select>
      <label for="question_2">${WHY}</label>
      <textarea id="question_2"></textarea>
    </form>
  </body>
</html>`;

export const USED = 'Which of these have you used?';
export const CONSENT = 'I agree to the privacy notice';

/** An application with boxes to tick: a group of them, and a consent. */
export const BOXES = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <fieldset>
        <legend>${USED}</legend>
        <label><input type="checkbox" name="radar" /> Radar</label>
        <label><input type="checkbox" name="sonar" /> Sonar</label>
        <label><input type="checkbox" name="charts" /> Paper charts</label>
      </fieldset>
      <label><input type="checkbox" name="agree" /> ${CONSENT}</label>
    </form>
  </body>
</html>`;

export const PORT = 'Which port are you nearest?';

/**
 * An application with a box that lists only what's typed into it, drawn as Ashby's is: no list
 * until it's typed in, a list named by `aria-controls` once it is, a click takes a result, and
 * Escape shuts it.
 */
export const SEARCHED = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="port">${PORT}</label>
      <input id="port" role="combobox" aria-autocomplete="list" aria-expanded="false" />
      <ul id="port-list" role="listbox" hidden></ul>
    </form>
    <script>
      const PORTS = ['Portsmouth', 'Portland, Maine', 'Port Talbot', 'Dover', 'Southampton'];
      const box = document.getElementById('port');
      const list = document.getElementById('port-list');
      const shut = () => {
        list.hidden = true;
        list.replaceChildren();
        box.setAttribute('aria-expanded', 'false');
      };
      box.addEventListener('input', () => {
        const words = box.value.trim().toLowerCase();
        if (words === '') return shut();
        list.replaceChildren();
        for (const port of PORTS.filter((each) => each.toLowerCase().includes(words))) {
          const option = document.createElement('li');
          option.setAttribute('role', 'option');
          option.textContent = port;
          option.addEventListener('click', () => {
            box.value = port;
            shut();
          });
          list.append(option);
        }
        list.hidden = false;
        box.setAttribute('aria-controls', 'port-list');
        box.setAttribute('aria-expanded', 'true');
      });
      box.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') shut();
      });
    </script>
  </body>
</html>`;

export const SAILED = 'When did you last sail?';

/** An application with a date to give, no earlier than 1 December 2026. */
export const DATED = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="sailed">${SAILED}</label>
      <input id="sailed" type="date" min="2026-12-01" />
    </form>
  </body>
</html>`;

/**
 * An application of two pages at one address: "Next" puts the second page's questions where the
 * first's were, as a form of several steps does, with no new page loaded and no new address.
 */
export const STEPS = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form id="application">
      <h2>Step 1 of 2: Your details</h2>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="last_name">Last Name*</label>
      <input id="last_name" type="text" aria-required="true" />
      <label for="email">Email*</label>
      <input id="email" type="email" aria-required="true" />
      <button type="button" id="next">Next</button>
    </form>
    <template id="second">
      <h2>Step 2 of 2: A little more</h2>
      <label for="phone">Phone</label>
      <input id="phone" type="tel" />
      <label for="why">${WHY}</label>
      <textarea id="why"></textarea>
    </template>
    <script>
      document.getElementById('next').addEventListener('click', () => {
        const second = document.getElementById('second');
        document.getElementById('application').replaceChildren(second.content.cloneNode(true));
      });
    </script>
  </body>
</html>`;

/** The description of the job, before its application is opened: no form on it. */
export const POSTING = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Harbour Pilot at Practice Studio</title></head>
  <body><h1>Harbour Pilot</h1><p>Bring ships in safely.</p><a href="/practice-studio/jobs/4100">Apply</a></body>
</html>`;

export const TAKE = 'What is your take on rotating the night crossings?';

/** An application with one question asking their view, which gets the opinion card. */
export const OPINION = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="question_1">${TAKE}*</label>
      <textarea id="question_1" aria-required="true"></textarea>
    </form>
  </body>
</html>`;

export const URGENT = 'How do you prioritise when everything is urgent?';

/** An application with one question asking how they work, which gets the how-you-work card. */
export const HOW = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="question_1">${URGENT}*</label>
      <textarea id="question_1" aria-required="true"></textarea>
    </form>
  </body>
</html>`;

export const CHARTS = 'Which charting packages have you worked with?';

/** An application asking what they've used, which its own card offers taps for, and one more. */
export const USED_CHARTS = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
      <label for="first_name">First Name*</label>
      <input id="first_name" type="text" aria-required="true" />
      <label for="question_1">${CHARTS}*</label>
      <textarea id="question_1" aria-required="true"></textarea>
      <label for="question_2">${SPONSORSHIP}</label>
      <select id="question_2">
        <option value="">Select...</option><option value="1">Yes</option><option value="0">No</option>
      </select>
    </form>
  </body>
</html>`;

/**
 * SPEC 2.4's wider list of questions fillfree never guesses, one each, in words forms ask them
 * in: the ones answered yes or no as lists, the ones that ask for an account as boxes to write in.
 */
export const NEVER_GUESSED: readonly (readonly [question: string, asks: 'choice' | 'words'])[] = [
  ['Did you use AI tools to help write any part of this application?', 'choice'],
  ['Please explain any gaps in your employment history.', 'words'],
  ['What is your reason for leaving your current role?', 'words'],
  ['What would you say is your greatest weakness?', 'words'],
  ['Do you have any health conditions or caring responsibilities we should plan around?', 'words'],
  ['Are you 18 years of age or older?', 'choice'],
  ['Have you ever been convicted of a criminal offence?', 'choice'],
  ['Will you consent to a background check?', 'choice'],
  ['Are you willing to take a pre-employment drug test?', 'choice'],
  ['Do you hold an active security clearance?', 'choice'],
  ['Are you bound by a non-compete agreement with your current employer?', 'choice'],
];

/** An application that asks each of `NEVER_GUESSED`, and nothing else. */
export const NEVER_ASKED = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${TITLE}</title></head>
  <body>
    <form>
${NEVER_GUESSED.map(([question, asks], index) => {
  const id = `question_${String(index + 1)}`;
  const answer =
    asks === 'choice'
      ? `<select id="${id}"><option value="">Select...</option><option>Yes</option><option>No</option></select>`
      : `<textarea id="${id}"></textarea>`;
  return `      <label for="${id}">${question}</label>\n      ${answer}`;
}).join('\n')}
    </form>
  </body>
</html>`;

/** The pages above by their address's last part; any other address shows the application. */
const PAGES: Readonly<Partial<Record<string, string>>> = {
  posting: POSTING,
  opinion: OPINION,
  how: HOW,
  charts: USED_CHARTS,
  never: NEVER_ASKED,
  questions: QUESTIONS_ONLY,
  boxes: BOXES,
  search: SEARCHED,
  date: DATED,
  steps: STEPS,
};

/**
 * The side panel's page at a side panel's width, with the job's page showing in the same window:
 * the tab opened last is the one showing, so it's the one the panel is beside, as in a browser.
 */
export async function beside(
  context: BrowserContext,
  extensionId: string,
  {
    path = '/practice-studio/jobs/4100',
    width = 380,
    before,
  }: { path?: string; width?: number; before?: (panel: Page) => Promise<unknown> } = {},
): Promise<{ panel: Page; job: Page }> {
  const panel = await context.newPage();
  await panel.setViewportSize({ width, height: 800 });
  await before?.(panel);
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const job = await context.newPage();
  await job.route(`${BOARD}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: PAGES[new URL(route.request().url()).pathname.split('/').at(-1) ?? ''] ?? APPLICATION,
    }),
  );
  await job.goto(`${BOARD}${path}`);
  return { panel, job };
}

/** Gives fillfree the fixture resume, as onboarding's resume step does. */
export async function withResume(page: Page, extensionId: string): Promise<void> {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
}

/** Gives fillfree a made-up harbour pilot's profile, in use, as the profiles table keeps one. */
export async function withPilot(page: Page): Promise<void> {
  const profile = {
    id: 'profile-of-a-pilot',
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
        company: 'Coastal Crossings',
        title: 'Deputy Harbour Pilot',
        location: '',
        start: '2016-03',
        end: '2025-03',
        current: false,
        summary: '',
        highlights: [],
      },
    ],
    education: [],
    skills: ['Ship handling', 'Passage planning', 'Tidal modelling', 'Radar plotting'].map(
      (name, at) => ({ id: `skill-${String(at)}`, name, category: '' }),
    ),
    projects: [],
    certifications: [],
    languages: [],
  };
  await putRecord(page, 'fillfree', 'profiles', profile);
  await putSetting(page, 'profileInUse', profile.id);
}

/** The card the panel asks a question in. */
export const card = (panel: Page) => panel.getByRole('region', { name: /^One for you/ });

const HOUR = 60 * 60 * 1000;

/** An application as the tracker keeps one, made up. */
export const applicationRecord = (id: string, over: Record<string, unknown>) => ({
  id,
  createdAt: Date.now() - 48 * HOUR,
  updatedAt: Date.now() - 48 * HOUR,
  address: `https://jobs.lever.co/saltmarsh-ferries/${id}/apply`,
  title: '',
  stage: 'saved',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
  ...over,
});

/** Today in the browser's own time, as a date field writes it, and 10:00 tomorrow there. */
export const daysIn = (page: Page): Promise<{ today: string; tomorrowAtTen: number }> =>
  page.evaluate(() => {
    const day = new Date();
    const two = (part: number) => String(part).padStart(2, '0');
    return {
      today: `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      tomorrowAtTen: new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 10).getTime(),
    };
  });

/**
 * Gives the person a search for the panel's quiet pages to show: two applications in play, one
 * sent now with a step due today, the other with an interview at 10:00 tomorrow, and a weekly goal
 * of 5. From one of fillfree's pages; a panel open already reads it once reloaded.
 */
export async function withSearch(page: Page): Promise<void> {
  const { today, tomorrowAtTen } = await daysIn(page);
  await putRecord(
    page,
    'fillfree',
    'records',
    applicationRecord('search-1', {
      title: 'Deck Officer',
      company: 'Saltmarsh Ferries',
      stage: 'applied',
      sentAt: Date.now(),
      sentBy: 'person',
      steps: [{ id: 's1', words: 'Send references to Saltmarsh Ferries', at: 1, due: today }],
    }),
  );
  await putRecord(
    page,
    'fillfree',
    'records',
    applicationRecord('search-2', {
      title: 'Harbour Pilot',
      company: 'Brightwater Ports',
      stage: 'interviewing',
    }),
  );
  await putRecord(page, 'fillfree', 'interviews', {
    uid: 'search-interview',
    calendarId: 'calendar-1',
    recordId: 'search-2',
    title: 'Interview: Harbour Pilot',
    start: tomorrowAtTen,
    end: tomorrowAtTen + HOUR,
    place: '',
    people: [],
    foundAt: 1,
  });
  await putSetting(page, 'weeklyGoal', 5);
}

/** A made-up job as the feed keeps it, first kept at `at`. */
export const feedJob = (id: string, title: string, at: number, company = 'Island Lines') => ({
  id,
  createdAt: at,
  updatedAt: at,
  source: 'lever',
  sourceId: `${company.toLowerCase().replaceAll(' ', '-')}/${id}`,
  title,
  company,
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/${company.toLowerCase().replaceAll(' ', '-')}/${id}`,
  application: { state: 'unknown' },
  alsoOn: [],
});

/** A feed job's posting as the refresh keeps it: what it asks for, a line each. */
export const posting = (jobId: string, ...lines: string[]) => ({
  jobId,
  from: `lever|${jobId}`,
  stamp: '0'.repeat(64),
  parts: [{ headings: ['What you bring'], lines, items: lines.map((_, at) => at) }],
});

/**
 * Four jobs kept since the Jobs page was last looked at, for the panel away from a job (DESIGN 7,
 * "New jobs in the panel, away from a job"): the first kept the best fit for Alex Rivera's resume,
 * a product designer's, the last with no posting to measure. From one of fillfree's pages.
 */
export async function withNewJobs(page: Page): Promise<void> {
  const now = Date.now();
  const jobs = [
    feedJob('feed-1', 'Service Designer', now, 'Brightwater Ports'),
    feedJob('feed-2', 'Route Analyst', now + 1, 'Northwind Freight'),
    feedJob('feed-3', 'Deck Officer', now + 2, 'Harbour Ferries'),
    feedJob('feed-4', 'Dock Scheduler', now + 3),
  ];
  const postings = [
    posting('feed-1', 'Figma', 'Prototyping', 'User research', 'Accessibility reviews'),
    posting('feed-2', 'Route planning', 'Prototyping', 'User research with drivers', 'Forecasting'),
    posting('feed-3', 'Watchkeeping certificate', 'Radar navigation', 'Cargo handling'),
  ];
  for (const each of postings) await putRecord(page, 'fillfree', 'postings', each);
  for (const job of jobs) await putRecord(page, 'fillfree', 'jobs', job);
}
