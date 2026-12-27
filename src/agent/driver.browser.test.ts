import { afterEach, describe, expect, it } from 'vitest';
import greenhouse from '../../e2e/sites/greenhouse/application.html?raw';
import lever from '../../e2e/sites/lever/application.html?raw';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import { formIn } from '../app/panel/beside';
import { formInTurn, IN_TURN } from '../engine/in-turn-form';
import type { Answers } from '../engine/plan';
import type { CodeFill } from '../engine/run';
import { createListener, type Transport } from '../messaging/protocol';
import { pageHandlers } from '../page/answer';
import { PageContract } from '../page/contract';
import { ElementIds } from '../page/snapshot/ids';
import { Profile } from '../profiles/profile';
import type { ClosedAsked, Picked } from '../writing/picks';
import { heardOn } from '../questions/heard';
import type { AgentElement } from './action';
import {
  drivenPage,
  type Answered,
  type Driving,
  type OpenAsked,
  type Puts,
  type Where,
} from './driver';
import { runAgent, type AgentPage, type Ending, type NewAnswer, type Remembered } from './loop';
import { newWordsIn } from './new-words';
import { submitOf } from './their-part';

/*
 * The agent's loop driving a real page: the Lever stand-in in a frame of its own,
 * its scripts running, fillfree's script's handlers on it, and a model that plays back a script.
 * Messages go to the handlers as the browser would carry them, checked both ways.
 */

const EXTENSION = 'fillfree-test';
const FRAME = 'lever-frame';
const BUDGET = { turns: 10, ms: 60_000 };
const GOAL = 'Fill the application for Harbour Pilot at Practice Studio up to its submit button.';
const LEVER = 'https://jobs.lever.co/practice-studio/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e/apply';
const AUTO = { mode: 'auto-submit' as const, sentToday: 0, dailyCap: 10 };
const GREENHOUSE = 'https://job-boards.greenhouse.io/practicestudio/jobs/4100';

/** A made-up person, with a start date saved on "answer once" and nothing on sponsorship. */
const PERSON: Answers = {
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
  }),
  saved: [{ topic: 'start', choice: 'two-weeks', date: null }],
  workIn: null,
};

afterEach(() => {
  document.body.replaceChildren();
  for (const style of document.head.querySelectorAll('style[data-copied-style]')) style.remove();
});

/**
 * A stand-in's page as this page, its styles and its scripts running. It goes into this page
 * itself, not a frame: the page reader knows a field by its kind of element, and a frame's
 * elements are another window's kinds.
 */
function show(html: string) {
  for (const style of document.head.querySelectorAll('style[data-copied-style]')) style.remove();
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  for (const style of parsed.head.querySelectorAll('style')) {
    const kept = document.createElement('style');
    kept.dataset['copiedStyle'] = '';
    kept.textContent = style.textContent;
    document.head.append(kept);
  }
  document.body.replaceChildren(
    ...[...parsed.body.childNodes].map((node) => document.importNode(node, true)),
  );
  // A script copied in doesn't run; one made here does, as the page's own would.
  for (const copied of document.body.querySelectorAll('script')) {
    const script = document.createElement('script');
    script.textContent = copied.textContent;
    copied.replaceWith(script);
  }
}

/**
 * A line to fillfree's script's handlers on this page, under a frame's name, as the panel holds
 * one to a frame. `gone` says when the frame has gone, and its script answers nothing.
 */
function lineTo(frame: string, gone = () => false): Where {
  const handlers = pageHandlers(document, new ElementIds(), frame);
  const listener = createListener(PageContract, handlers, EXTENSION, frame);
  const transport: Transport = (envelope) =>
    new Promise((done) => {
      if (gone() || listener(envelope, { id: EXTENSION }, done) === undefined) done(undefined);
    });
  return { frame, transport, form: formIn(0, frame, transport) };
}

/** The Lever stand-in as this page, and the agent's page driving it. */
function onLever(
  wait?: (ms: number) => Promise<void>,
  answers: Answers = PERSON,
  filledFrom?: Driving['filledFrom'],
) {
  show(lever);
  const where = lineTo(FRAME);
  const driver = drivenPage({
    locate: () => Promise.resolve(where),
    answers,
    ...(wait === undefined ? {} : { wait }),
    ...(filledFrom === undefined ? {} : { filledFrom }),
  });
  return { page: document, driver };
}

const step = (action: object): ScriptStep => ({ value: { step: action } });

/** The questions a run stopped for, in the form's words; none where it ended another way. */
const askedIn = (ending: Ending): string[] =>
  ending.why === 'asked' && 'fields' in ending.ask
    ? ending.ask.fields.map(({ words }) => words)
    : [];

/**
 * The person answers the Lever stand-in's two questions only they can, on the page, and the rest
 * the form needs that a test's person has no answer kept for, as they would before letting
 * fillfree send it: a run asks for each that's empty as it comes to the submit (SPEC 2.4).
 */
function answerTheirs(page: Document) {
  const resume = new DataTransfer();
  resume.items.add(new File(['A made-up resume.'], 'resume.pdf', { type: 'application/pdf' }));
  const file = page.querySelector<HTMLInputElement>('input[type="file"][name="resume"]');
  if (file !== null) file.files = resume.files;
  const place = page.querySelector<HTMLInputElement>('input[name="location"]');
  if (place !== null) place.value = 'Ystad, SWE';
  page.querySelector<HTMLInputElement>(LANGUAGE)?.click();
  for (const [field, choice] of [
    ['field0', 'Yes'],
    ['field1', 'No'],
  ] as const) {
    page.querySelector<HTMLInputElement>(`input[name$="[${field}]"][value="${choice}"]`)?.click();
  }
}

/** One of the languages the Lever stand-in asks for. */
const LANGUAGE = 'input[type="checkbox"][value="Swedish"]';

/**
 * Takes the two questions off the Lever stand-in that `answerTheirs` answers with something new,
 * for a form auto-submit may send: it holds one with an answer the person hasn't kept.
 */
function asksNothingNew(page: Document) {
  page.querySelector('[data-qa="location-question"]')?.remove();
  page.querySelector(LANGUAGE)?.closest('ul')?.closest('li')?.remove();
}

/**
 * More of a form's questions on the Lever stand-in, after its own: a list no saved answer covers,
 * a box agreeing to the employer's privacy policy, and two the page answers itself (a list with no
 * "Select..." and a box ticked from the start). None is needed to send it.
 */
function askAlso(page: Document) {
  const asked = page.createElement('div');
  asked.innerHTML = `
    <label>
      <div class="words">Which office would you work from?</div>
      <div>
        <select name="office">
          <option value="">Select...</option>
          <option value="Harbourside">Harbourside</option>
          <option value="Old Town">Old Town</option>
        </select>
      </div>
    </label>
    <label>
      <input type="checkbox" name="privacy" />
      I agree to Practice Studio's privacy policy
    </label>
    <label>
      <div class="words">Which crossing do you work best on?</div>
      <div>
        <select name="crossing">
          <option value="day">Day crossings</option>
          <option value="night">Night crossings</option>
        </select>
      </div>
    </label>
    <label>
      <input type="checkbox" name="news" checked />
      Send me news from Practice Studio
    </label>`;
  page.querySelector('label[for="additional-information"]')?.parentElement?.before(asked);
}

/** What a test's AI picks of a page's closed questions: nothing where it couldn't be asked. */
type Picks = (closed: readonly ClosedAsked[]) => readonly Picked[] | undefined;

/**
 * A page `shown` as this page, and the agent's page driving it, its closed questions picked by
 * `picks`, each call's questions kept in `asked`.
 */
function picking(shown: () => void, picks: Picks) {
  shown();
  const where = lineTo(FRAME);
  const asked: ClosedAsked[][] = [];
  const driver = drivenPage({
    locate: () => Promise.resolve(where),
    answers: PERSON,
    wait: () => Promise.resolve(),
    picks: (closed, address) => {
      expect(address).toBe(location.href);
      asked.push([...closed]);
      return Promise.resolve(picks(closed));
    },
  });
  return { driver, asked };
}

/**
 * A made-up person with three jobs: a deck officer's two years since December 2024, a deckhand's
 * two before it, and a barista's four before that.
 */
const SAILOR: Answers = {
  ...PERSON,
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    experience: [
      {
        id: 'x1',
        title: 'Deck Officer',
        company: 'Harbour Ferries',
        start: '2024-12',
        end: null,
        current: true,
      },
      {
        id: 'x2',
        title: 'Deckhand',
        company: 'Coastal Crossings',
        start: '2020-01',
        end: '2022-01',
      },
      { id: 'x3', title: 'Barista', company: 'Quayside Coffee', start: '2016-01', end: '2020-01' },
    ],
  }),
  today: new Date(Date.UTC(2026, 11, 11)),
};

/** A form asking years in the kind of role, as a list and in words. */
function showRoleYears() {
  show(`
    <form>
      <label for="years">How many years of experience do you have in this type of role?</label>
      <select id="years" name="years" required>
        <option value="">Select...</option>
        <option>Less than 1 year</option>
        <option>1-2 years</option>
        <option>3-5 years</option>
        <option>6+ years</option>
      </select>
      <label for="relevant">Years of relevant experience</label>
      <input id="relevant" name="relevant" type="text">
    </form>`);
}

/** The driver on a page, with their AI naming `like` as the jobs like the role, counted. */
function namingJobs(shown: () => void, like: readonly string[] | undefined, answers = SAILOR) {
  shown();
  const where = lineTo(FRAME);
  let asked = 0;
  const driver = drivenPage({
    locate: () => Promise.resolve(where),
    answers,
    wait: () => Promise.resolve(),
    jobsLike: () => {
      asked += 1;
      return Promise.resolve(like);
    },
  });
  return { driver, asked: () => asked };
}

/** The pick of a question by its words: its field, and the choices given. */
const pick = (closed: readonly ClosedAsked[], words: string, choices: string[]): Picked[] => {
  const one = closed.find(({ question }) => question.includes(words));
  return one === undefined ? [] : [{ id: one.id, choices }];
};

/** The Lever stand-in with `askAlso`'s questions, as `picking` drives it. */
const leverPicking = (picks: Picks) =>
  picking(() => {
    show(lever);
    askAlso(document);
  }, picks);

/**
 * A form whose list brings up another once it's chosen, with two lone boxes that ask something
 * of the person.
 */
const LICENCE = `
  <form>
    <label for="licence">Do you hold a boatmaster’s licence?</label>
    <select id="licence" name="licence" required>
      <option value="">Select...</option>
      <option>Yes</option>
      <option>No</option>
    </select>
    <div id="more" hidden>
      <label for="class">Which class of licence?</label>
      <select id="class" name="class">
        <option value="">Select...</option>
        <option>Inland waters</option>
        <option>Coastal waters</option>
      </select>
    </div>
    <label><input type="checkbox" name="aid" /> I hold a first-aid certificate</label>
    <label><input type="checkbox" name="night" /> I have crewed a night crossing</label>
    <script>
      document.getElementById('licence').addEventListener('change', (event) => {
        document.getElementById('more').hidden = event.target.value !== 'Yes';
      });
    </script>
  </form>`;
const showLicence = () => {
  show(LICENCE);
};

/**
 * A form whose list holds no choices until it's opened, as Greenhouse's lists do: opened by a key,
 * shut by Escape, and a choice taken when it's pressed. Each time it's opened is counted on it.
 * One that `waits` on a licence asked before it offers its choices only once that's a yes.
 */
function showCrossings({ names = ['Day crossings', 'Night crossings'], waits = false } = {}) {
  show(`
    <form>
      ${
        waits
          ? `<label for="licence">Do you hold a boatmaster’s licence?</label>
            <select id="licence" name="licence">
              <option value="">Select...</option>
              <option>Yes</option>
              <option>No</option>
            </select>`
          : ''
      }
      <label for="crossing">Which crossing would you work on?</label>
      <input id="crossing" role="combobox" aria-controls="crossing-list" aria-expanded="false" />
      <ul id="crossing-list" role="listbox" hidden></ul>
    </form>`);
  const input = document.querySelector<HTMLInputElement>('#crossing');
  const list = document.querySelector<HTMLUListElement>('#crossing-list');
  if (input === null || list === null) throw new Error('no list');
  const shut = () => {
    list.replaceChildren();
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };
  input.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') {
      shut();
      return;
    }
    if (key !== 'ArrowDown') return;
    input.dataset['opened'] = String(Number(input.dataset['opened'] ?? 0) + 1);
    const licence = document.querySelector<HTMLSelectElement>('#licence');
    const offered = licence === null || licence.value === 'Yes' ? names : [];
    list.replaceChildren(
      ...offered.map((name) => {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = name;
        option.addEventListener('click', () => {
          input.value = name;
          shut();
        });
        return option;
      }),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  });
}

describe('the agent’s loop on a real page', () => {
  it('fills a fixture page in one call: what code allows goes in, and the model is told which it refused and why', async () => {
    const { page, driver } = onLever();
    const { elements } = await driver.read();
    const idOf = (words: string) => elements.find(({ label }) => label.includes(words))?.id ?? '';
    const why = idOf('What draws you to working on the water?');
    const languages = idOf('Which languages do you work in?');
    const start = idOf('When could you start?');
    const sponsorship = idOf('need sponsorship');
    const model = scriptedProvider([
      step({
        action: 'fill_page',
        fills: [
          { id: why, value: 'I grew up working the ferries.' },
          { id: 'e999', value: 'Anything' },
          { id: languages, value: 'Klingon' },
          { id: start, value: 'Tomorrow' },
          { id: sponsorship, value: 'No' },
        ],
      }),
      step({ action: 'stop', reason: 'Everything I can answer is in.' }),
    ]);

    const run = await runAgent({ goal: GOAL, page: driver, model, budget: BUDGET });

    // It stopped at the form's end, so the person's asked what the form still needs, and only that.
    expect(askedIn(run.ending)).toEqual([
      'Resume/CV',
      'Current location',
      'Are you legally authorised to work in the country this job is based in?',
      'Will you now or in the future need sponsorship to work there?',
      'Which languages do you work in?',
    ]);
    // Code went first: the name, the email and the start date saved on "answer once".
    const named = (name: string) => page.querySelector<HTMLInputElement>(`[name="${name}"]`);
    expect(named('name')?.value).toBe('Linnea Haverkamp');
    expect(named('email')?.value).toBe('linnea.h@example.com');
    const select = page.querySelector<HTMLSelectElement>('select');
    expect(select?.value).toBe('In two weeks');
    // The model's one call: its open answer went in, and the four it couldn't were refused.
    const answered = page.querySelector<HTMLTextAreaElement>('textarea:not([name="comments"])');
    expect(answered?.value).toBe('I grew up working the ferries.');
    expect(page.querySelectorAll('input[type="radio"]:checked')).toHaveLength(0);
    expect(run.log[0]?.refused?.map(({ id }) => id)).toEqual([
      'e999',
      languages,
      start,
      sponsorship,
    ]);
    expect(page.querySelectorAll('input[type="checkbox"]:checked')).toHaveLength(0);
    // And the next turn's memory tells the model which and why.
    const told = JSON.stringify(model.requests[1]);
    expect(told).toContain('e999 not filled (There is no e999 on this page.)');
    expect(told).toContain(
      `${languages} not filled (\\"Klingon\\" is not one of ${languages}'s choices.)`,
    );
    expect(told).toContain(`${start} not filled (${start} is the person's to answer`);
    expect(told).toContain(`${sponsorship} not filled`);
  });

  it('keeps a never-guessed question from the model though it has a saved answer code couldn’t put in', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    // The start date has a saved answer, and the site takes nothing in its list.
    page.querySelector('select')?.setAttribute('disabled', '');
    const { elements } = await driver.read();
    await driver.codeFirst();
    page.querySelector('select')?.removeAttribute('disabled');
    const start = elements.find(({ label }) => label.includes('When could you start?'));

    const after = await driver.read();

    expect(start?.guarded).toBe(true);
    expect(after.elements.find(({ id }) => id === start?.id)?.guarded).toBe(true);
    expect(page.querySelector('select')?.value).toBe('');
  });

  it('stops for a test before its model is asked, then keeps it from the model: its fill refused, the person’s to do until they have, guarded after (SPEC 2.4)', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    answerTheirs(page);
    // The stand-in's open question, asked as a test of what they know.
    for (const words of page.querySelectorAll('.words')) {
      if (words.textContent === 'What draws you to working on the water?') {
        words.textContent = 'How would you design a rate limiter?';
      }
    }
    const found = [{ assessment: 'test', label: 'How would you design a rate limiter?' }];
    const asked = async () =>
      (await driver.read()).elements.find(({ label }) => label.includes('rate limiter'));
    const test = await asked();
    expect(test).toMatchObject({ guarded: true, theirs: true, assessment: true });
    expect((await driver.read()).assessments).toEqual(found);
    const model = scriptedProvider([
      step({ action: 'fill_page', fills: [{ id: test?.id, value: 'A token bucket.' }] }),
      step({ action: 'stop', reason: 'Everything I can answer is in.' }),
    ]);
    const remembered = { newWords: false };
    const go = () => runAgent({ goal: GOAL, page: driver, model, budget: BUDGET, remembered });

    // It stops for them before the model is asked; once they carry on, the model is asked.
    const stopped = await go();
    const requested = model.requests.length;
    const run = await go();

    expect(stopped.ending).toEqual({ why: 'paused', pause: { why: 'assessment', found } });
    expect(requested).toBe(0);
    expect(JSON.stringify(model.requests)).not.toContain('rate limiter');
    const answer = page.querySelector<HTMLTextAreaElement>('textarea:not([name="comments"])');
    expect(answer?.value).toBe('');
    // Its one fill refused, the model is told why.
    expect(run.log[0]?.waited).toBe(
      `${test?.id ?? ''}: ${test?.id ?? ''} is the person's to answer: fillfree never answers it.`,
    );
    // Done by them on the page, it's no longer theirs to do or to stop for, and still not the
    // model's.
    if (answer !== null) answer.value = 'A token bucket per caller, refilled each second.';
    expect(await asked()).toMatchObject({ guarded: true, assessment: true });
    expect((await asked())?.theirs).toBeUndefined();
    expect((await driver.read()).assessments).toBeUndefined();
  });

  it('stops for what starts an assessment, then never presses it: the model is told it’s the person’s, and the page never hears it (SPEC 2.4)', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    let started = 0;
    const start = page.createElement('button');
    start.type = 'button';
    start.textContent = 'Start the 30-minute test';
    start.addEventListener('click', () => (started += 1));
    page.querySelector('form')?.append(start);
    const shown = (await driver.read()).elements.find(({ label }) => label.includes('30-minute'));
    expect(shown).toMatchObject({ role: 'button', guarded: true, assessment: true });
    const model = scriptedProvider([
      step({ action: 'click', id: shown?.id }),
      step({ action: 'stop', reason: 'Everything I can answer is in.' }),
    ]);
    const remembered = { newWords: false };
    const go = () => runAgent({ goal: GOAL, page: driver, model, budget: BUDGET, remembered });

    const stopped = await go();
    const run = await go();

    expect(stopped.ending).toEqual({
      why: 'paused',
      pause: {
        why: 'assessment',
        found: [{ assessment: 'timed', label: 'Start the 30-minute test' }],
      },
    });
    expect(run.log[0]?.waited).toBe(
      `${shown?.id ?? ''} starts an assessment: it's the person's to do.`,
    );
    // They were told of it, so the run goes on, and never asks for it again.
    expect(askedIn(run.ending)).toContain('Which languages do you work in?');
    expect(askedIn(run.ending)).not.toContain('Start the 30-minute test');
    expect(JSON.stringify(model.requests)).not.toContain('30-minute');
    // Pressed by fillfree's script anyway, it isn't: the page takes no click from it.
    expect(await driver.click(shown?.id ?? '')).toMatchObject({ done: false });
    expect(started).toBe(0);
  });

  it('keeps how they heard of the job from the model, and says it from where fillfree found it', async () => {
    const heardOf = async (driver: ReturnType<typeof onLever>['driver']) =>
      (await driver.read()).elements.find(({ label }) => label.includes('How did you hear'));

    // A page they came to themselves: theirs, and as the form doesn't need it, no run waits on it.
    const theirs = onLever(() => Promise.resolve());
    await theirs.driver.read();
    await theirs.driver.codeFirst();
    const left = await heardOf(theirs.driver);
    expect(left?.guarded).toBe(true);
    expect([left?.value, left?.theirs]).toEqual([undefined, undefined]);

    // A job fillfree found on the employer's board: code says so.
    const heard = heardOn('lever');
    const found = onLever(() => Promise.resolve(), heard && { ...PERSON, heard });
    await found.driver.read();
    await found.driver.codeFirst();
    expect(await heardOf(found.driver)).toMatchObject({
      guarded: true,
      value: 'Your careers page',
    });
  });

  it('keeps years with a skill from the model: code answers what the resume dates, and the rest is the person’s', async () => {
    // Two whole years with radar, from 2018 to 2020; sonar in the skills list alone, undated.
    const profile = Profile.parse({
      ...PERSON.profile,
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deck officer',
          start: '2018-01',
          end: '2020-01',
          highlights: ['Plotted every crossing on the radar'],
        },
      ],
      skills: [{ id: 's1', name: 'Sonar' }],
    });
    show(`
      <form>
        <label>How many years of experience do you have with radar? <input name="radar"></label>
        <fieldset>
          <legend>Do you have 3+ years of experience with radar?</legend>
          <label><input type="radio" name="more" value="Yes" required> Yes</label>
          <label><input type="radio" name="more" value="No" required> No</label>
        </fieldset>
        <label>How many years of experience do you have with sonar? <input name="sonar" required></label>
        <button type="submit">Submit application</button>
      </form>
    `);
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: { ...PERSON, profile },
      wait: () => Promise.resolve(),
    });
    await driver.read();
    await driver.codeFirst();

    const { elements } = await driver.read();
    const asked = (words: string) => elements.find(({ label }) => label.includes(words));
    // Code put in the years the resume shows; the model may touch none of the three.
    expect(document.querySelector<HTMLInputElement>('[name="radar"]')?.value).toBe('2');
    expect(asked('with radar?')).toMatchObject({ guarded: true, value: '2' });
    // A yes they haven't the years for, and years it can't date: theirs, as the form needs them.
    expect(asked('3+ years')).toMatchObject({ guarded: true, theirs: true });
    expect(asked('with sonar?')).toMatchObject({ guarded: true, theirs: true });
  });

  it('marks a question it never guesses as the person’s while it’s unanswered, not once answered, nor while locked', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    const theirs = async () =>
      (await driver.read()).elements
        .filter((each) => each.theirs === true)
        .map(({ label }) => label);

    // The start date has a saved answer, so it's code's; the other two are the person's.
    expect(await theirs()).toEqual([
      expect.stringContaining('legally authorised to work'),
      expect.stringContaining('need sponsorship'),
    ]);
    for (const radio of page.querySelectorAll<HTMLInputElement>('input[name$="[field1]"]')) {
      radio.disabled = true;
    }
    expect(await theirs()).toEqual([expect.stringContaining('legally authorised to work')]);
    answerTheirs(page);
    expect(await theirs()).toEqual([]);
  });

  it('ends a submit the site takes, with no answer in the browser, with one application and the person asked', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    asksNothingNew(shown);
    answerTheirs(shown);
    // The stand-in as it is at its own address, an employer's board on Lever, where auto-submit
    // may press a submit. Its button counts the application, as the site's server would, and
    // the page shows nothing after: the browser never hears whether it went.
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const submit = (await page.read()).elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'click', id: submit }),
      step({ action: 'click', id: submit }),
    ]);

    const run = await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    expect(run.ending).toEqual({ why: 'paused', pause: { why: 'submit-unclear' } });
    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(1);
    // Never pressed again: the model isn't even asked a second time.
    expect(model.remaining()).toBe(1);
  });

  it('answers the right to work where the job is, as its board says, as the panel’s fill does', async () => {
    const authorised = 'input[name="cards[7a1c2e4b-0d3f-4a5b-8c6d-9e0f1a2b3c4d][field0]"]:checked';
    // A person who can work in Norway, as "answer once" keeps it, on a job its board says is there.
    const person: Answers = {
      ...PERSON,
      saved: [...PERSON.saved, { topic: 'work', country: 'NO', choice: 'yes' }],
      workIn: ['NO'],
    };
    const asked: string[] = [];
    const fill = async (whereIs?: (address: string) => Promise<readonly string[]>) => {
      show(lever);
      const where = lineTo(FRAME);
      const driver = drivenPage({
        locate: () => Promise.resolve(where),
        answers: person,
        ...(whereIs === undefined ? {} : { whereIs }),
        wait: () => Promise.resolve(),
      });
      await driver.read();
      await driver.codeFirst();
      await driver.read();
      return document.querySelector<HTMLInputElement>(authorised)?.value;
    };

    const known = await fill((address) => {
      asked.push(address);
      return Promise.resolve(['NO']);
    });
    const unknown = await fill();

    expect(known).toBe('Yes');
    // Asked once for the page's address, however often it's read.
    expect(asked).toEqual([location.href]);
    expect(unknown).toBeUndefined();
  });

  it('types no words that name another company the person is applying to, and says why', async () => {
    const theirs = { applying: ['Harbour Ferries', 'Practice Studio'], worked: ['Pier Cafe'] };
    const company = { name: 'Practice Studio', names: ['Practice Studio', 'practice-studio'] };
    const asked: string[] = [];
    const run = async (answers: Answers) => {
      show(lever);
      const where = lineTo(FRAME);
      const driver = drivenPage({
        locate: () => Promise.resolve(where),
        answers,
        wait: () => Promise.resolve(),
        namesAt: (address) => {
          asked.push(address);
          return Promise.resolve({ company, theirs });
        },
      });
      const read = await driver.read();
      const id = read.elements.find(({ label }) => label.includes('working on the water?'))?.id;
      const typed = async (words: string) => {
        const outcome = await driver.fill(id ?? '', words);
        const after = await driver.read();
        return { outcome, value: after.elements.find((each) => each.id === id)?.value };
      };
      return {
        named: await typed('Harbour Ferries runs the crossing I grew up on.'),
        theirs: await typed('Pier Cafe taught me knots, and Practice Studio has the boats.'),
      };
    };

    // A queued application's answers say whose names count: nothing is asked of the page.
    const queued = await run({ ...PERSON, company, theirs });
    expect(asked).toEqual([]);
    // The panel's run asks them of the page, once a run.
    const panel = await run(PERSON);
    expect(asked).toEqual([location.href]);

    for (const { named, theirs: own } of [queued, panel]) {
      expect(named).toEqual({
        outcome: {
          done: false,
          why: 'it names Harbour Ferries, which the person is also applying to: write it without that name',
        },
        // Nothing in the field: an empty one carries no value.
        value: undefined,
      });
      expect(own).toMatchObject({
        outcome: { done: true },
        value: 'Pier Cafe taught me knots, and Practice Studio has the boats.',
      });
    }
  });

  it('fills the open questions written from what they told fillfree, as new words, noting the entry each one put in told', async () => {
    const theirs = { applying: ['Harbour Ferries', 'Practice Studio'], worked: [] };
    const company = { name: 'Practice Studio', names: ['Practice Studio', 'practice-studio'] };
    show(lever);
    const where = lineTo(FRAME);
    const open: OpenAsked[] = [];
    const noted: { question: string; entryId: string }[] = [];
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: { ...PERSON, company, theirs },
      wait: () => Promise.resolve(),
      drafts: (asked) => {
        open.push(...asked);
        const [water, more] = asked;
        return Promise.resolve([
          {
            id: water?.id ?? '',
            words: 'I grew up on the crossing and swapped the rota there.',
            from: 'story-rota',
          },
          // Words naming another company they're applying to never go in.
          { id: more?.id ?? '', words: 'Harbour Ferries taught me the tides.', from: 'note-tides' },
        ]);
      },
      filledFrom: (filled) => Promise.resolve(noted.push(filled)),
    });
    await driver.read();
    await driver.codeFirst();

    expect(await driver.draftFirst?.()).toBe(1);
    expect(open.map(({ question }) => question)).toEqual([
      'What draws you to working on the water?',
      'Additional information',
    ]);
    const { elements } = await driver.read();
    expect(elements.find(({ label }) => label.includes('working on the water?'))).toMatchObject({
      value: 'I grew up on the crossing and swapped the rota there.',
      newWords: true,
    });
    expect(elements.find(({ label }) => label === 'Additional information')?.value).toBeUndefined();
    // Only the story that went in, for its entry to name the application: not the note left out.
    expect(noted).toEqual([
      { question: 'What draws you to working on the water?', entryId: 'story-rota' },
    ]);
  });

  it('picks the page’s closed questions from the resume, as answers new to the form, each asked once a run', async () => {
    const { driver, asked } = leverPicking((closed) => [
      ...pick(closed, 'languages', ['English', 'Swedish']),
      ...pick(closed, 'office', ['Old Town']),
    ]);
    await driver.read();
    await driver.codeFirst();

    expect(await driver.pickFirst?.()).toEqual({ filled: 2, left: 0 });
    // Never one the person tells, one the page holds, nor a box agreeing to the employer's terms.
    expect(asked).toEqual([
      [
        {
          id: expect.any(String) as string,
          question: 'Which languages do you work in?',
          choices: ['English', 'French', 'Swedish', 'Another language'],
          many: true,
        },
        {
          id: expect.any(String) as string,
          question: 'Which office would you work from?',
          choices: ['Harbourside', 'Old Town'],
          many: false,
        },
      ],
    ]);
    const { elements } = await driver.read();
    const named = (words: string) => elements.find(({ label }) => label.includes(words));
    expect(named('Which languages')).toMatchObject({
      value: 'English, Swedish',
      came: { from: 'new' },
      newWords: true,
    });
    expect(named('Which office')).toMatchObject({ value: 'Old Town', newWords: true });
    expect(named('Which office')).not.toHaveProperty('guarded');
    // A form that draws its list again as it's chosen, the choice now in its markup.
    for (const option of document.querySelectorAll<HTMLOptionElement>('[name="office"] option')) {
      option.defaultSelected = option.selected;
    }
    const drawn = await driver.read();
    expect(drawn.elements.find(({ label }) => label.includes('Which office'))).toMatchObject({
      newWords: true,
    });

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(asked).toHaveLength(1);
  });

  it('leaves to the person what their resume doesn’t answer, the model filling none of it, and stops for one the form needs', async () => {
    const { driver } = leverPicking(() => []);
    await driver.read();
    await driver.codeFirst();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 2 });

    const { elements } = await driver.read();
    const languages = elements.find(({ label }) => label.includes('Which languages'));
    const office = elements.find(({ label }) => label.includes('Which office'));
    expect(languages).toMatchObject({ guarded: true, theirs: true });
    expect(office).toMatchObject({ guarded: true });
    expect(office).not.toHaveProperty('theirs');
    expect(await driver.stopsFor?.()).toEqual([
      { id: languages?.id, words: 'Which languages do you work in?' },
    ]);
    // Whatever view of the page the model had.
    expect(await driver.fill(office?.id ?? '', 'Old Town')).toEqual({
      done: false,
      why: "it is the person's to answer: fillfree never answers it",
    });
  });

  it('leaves to the model what it couldn’t ask their AI, as without it, and asks no more this run', async () => {
    const { driver, asked } = leverPicking(() => undefined);
    await driver.read();
    await driver.codeFirst();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });

    const { elements } = await driver.read();
    expect(elements.find(({ label }) => label.includes('Which office'))).not.toHaveProperty(
      'guarded',
    );
    expect(await driver.stopsFor?.()).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it('puts nothing in, and leaves nothing to the person, once the run is stopped as their AI picks', async () => {
    const stop = new AbortController();
    const { driver } = leverPicking((closed) => {
      stop.abort();
      return pick(closed, 'office', ['Old Town']);
    });
    await driver.read();

    expect(await driver.pickFirst?.(stop.signal)).toEqual({ filled: 0, left: 0 });
    const { elements } = await driver.read();
    const office = elements.find(({ label }) => label.includes('Which office'));
    // Still on its “Select...”, so it holds nothing.
    expect(office?.role).toBe('select');
    expect(office).not.toHaveProperty('value');
    expect(office).not.toHaveProperty('guarded');
    expect(elements.find(({ label }) => label.includes('Which languages'))).not.toHaveProperty(
      'guarded',
    );
  });

  it('opens a list that shows its choices only once opened, to read them, and picks from them', async () => {
    const { driver, asked } = picking(
      () => {
        showCrossings();
      },
      (closed) => pick(closed, 'Which crossing', ['Night crossings']),
    );
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 1, left: 0 });
    expect(asked).toEqual([
      [
        {
          id: expect.any(String) as string,
          question: 'Which crossing would you work on?',
          choices: ['Day crossings', 'Night crossings'],
          many: false,
        },
      ],
    ]);
    expect(document.querySelector<HTMLInputElement>('#crossing')?.value).toBe('Night crossings');
    const { elements } = await driver.read();
    expect(elements.find(({ label }) => label.includes('Which crossing'))).toMatchObject({
      came: { from: 'new' },
      newWords: true,
    });
  });

  it('opens a list that shows nothing once a run, and asks their AI nothing of it', async () => {
    const { driver, asked } = picking(
      () => {
        showCrossings({ names: [] });
      },
      () => [],
    );
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(asked).toEqual([]);
    expect(document.querySelector<HTMLInputElement>('#crossing')?.dataset['opened']).toBe('1');
  });

  it('opens a list again once a pick has gone in, as it may offer its choices only then', async () => {
    const { driver, asked } = picking(
      () => {
        showCrossings({ waits: true });
      },
      (closed) => [
        ...pick(closed, 'boatmaster', ['Yes']),
        ...pick(closed, 'Which crossing', ['Night crossings']),
      ],
    );
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 2, left: 0 });
    expect(asked.map((each) => each.map(({ question }) => question))).toEqual([
      ['Do you hold a boatmaster’s licence?'],
      ['Which crossing would you work on?'],
    ]);
    expect(document.querySelector<HTMLInputElement>('#crossing')?.value).toBe('Night crossings');
  });

  it('opens a list again on a later go once another answer on the page has changed', async () => {
    const { driver, asked } = picking(
      () => {
        showCrossings({ waits: true });
      },
      (closed) => pick(closed, 'Which crossing', ['Day crossings']),
    );
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 1 });
    const licence = document.querySelector<HTMLSelectElement>('#licence');
    if (licence !== null) licence.value = 'Yes';
    expect(await driver.pickFirst?.()).toEqual({ filled: 1, left: 0 });
    expect(asked.map((each) => each.map(({ question }) => question))).toEqual([
      ['Do you hold a boatmaster’s licence?'],
      ['Which crossing would you work on?'],
    ]);
    expect(document.querySelector<HTMLInputElement>('#crossing')?.value).toBe('Day crossings');
  });

  it('opens no list and asks nothing once the run is stopped', async () => {
    const stop = new AbortController();
    stop.abort();
    const { driver, asked } = picking(
      () => {
        showCrossings();
      },
      () => [],
    );
    await driver.read();

    expect(await driver.pickFirst?.(stop.signal)).toEqual({ filled: 0, left: 0 });
    expect(asked).toEqual([]);
    expect(
      document.querySelector<HTMLInputElement>('#crossing')?.dataset['opened'],
    ).toBeUndefined();
  });

  it('puts in years in the kind of role from the jobs their AI names, counted in code, as new', async () => {
    const { driver, asked } = namingJobs(showRoleYears, ['x1', 'x2']);
    await driver.read();

    // The officer's two years and the deckhand's two: four, never the barista's.
    expect(await driver.pickFirst?.()).toEqual({ filled: 2, left: 0 });
    expect(document.querySelector<HTMLSelectElement>('#years')?.value).toBe('3-5 years');
    expect(document.querySelector<HTMLInputElement>('#relevant')?.value).toBe('4');
    const { elements } = await driver.read();
    const named = (words: string) => elements.find(({ label }) => label.includes(words));
    expect(named('this type of role')).toMatchObject({ came: { from: 'new' }, newWords: true });
    expect(named('this type of role')).not.toHaveProperty('theirs');
    expect(named('relevant')).toMatchObject({ value: '4', newWords: true });
    // Asked once a run.
    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(asked()).toBe(1);
  });

  it('counts the jobs it names from all their resumes, though the one in use leaves one out', async () => {
    const [officer, deckhand, barista] = SAILOR.profile?.experience ?? [];
    const inUse = Profile.parse({ ...SAILOR.profile, experience: [officer, barista] });
    const crossings = Profile.parse({
      ...inUse,
      id: 'p2',
      name: 'Crossings',
      experience: [deckhand],
    });
    const { driver } = namingJobs(showRoleYears, ['x1', 'x2'], {
      ...SAILOR,
      profile: inUse,
      profiles: [inUse, crossings],
    });
    await driver.read();

    // The officer's two years here and the deckhand's two on the other resume: four.
    expect(await driver.pickFirst?.()).toEqual({ filled: 2, left: 0 });
    expect(document.querySelector<HTMLSelectElement>('#years')?.value).toBe('3-5 years');
    expect(document.querySelector<HTMLInputElement>('#relevant')?.value).toBe('4');
  });

  it.each([
    ['names none', []],
    ['couldn’t be asked', undefined],
  ])('leaves years in the kind of role to the person where their AI %s', async (_, like) => {
    const { driver, asked } = namingJobs(showRoleYears, like);
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(asked()).toBe(1);
    const { elements } = await driver.read();
    expect(elements.find(({ label }) => label.includes('this type of role'))).toMatchObject({
      guarded: true,
      theirs: true,
    });
    expect(document.querySelector<HTMLInputElement>('#relevant')?.value).toBe('');
  });

  it('asks nothing of a page with no years in the kind of role, or once the run is stopped', async () => {
    const radar = namingJobs(() => {
      show(`
        <form>
          <label for="radar">How many years of experience do you have with radar?</label>
          <input id="radar" name="radar" type="text">
        </form>`);
    }, ['x1']);
    await radar.driver.read();
    expect(await radar.driver.pickFirst?.()).toEqual({ filled: 0, left: 0 });
    expect(radar.asked()).toBe(0);

    const stop = new AbortController();
    stop.abort();
    const stopped = namingJobs(showRoleYears, ['x1']);
    await stopped.driver.read();
    expect(await stopped.driver.pickFirst?.(stop.signal)).toEqual({ filled: 0, left: 0 });
    expect(stopped.asked()).toBe(0);
  });

  it('picks what a pick brings up on the page in the same go', async () => {
    const { driver, asked } = picking(showLicence, (closed) => [
      ...pick(closed, 'boatmaster', ['Yes']),
      ...pick(closed, 'Which class', ['Coastal waters']),
    ]);
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 2, left: 2 });
    expect(asked.map((each) => each.map(({ question }) => question))).toEqual([
      [
        'Do you hold a boatmaster’s licence?',
        'I hold a first-aid certificate',
        'I have crewed a night crossing',
      ],
      ['Which class of licence?'],
    ]);
    expect(document.querySelector<HTMLSelectElement>('#class')?.value).toBe('Coastal waters');
  });

  it('ticks a lone box their resume says yes to, and leaves one it says no to as it is, for the person', async () => {
    const { driver, asked } = picking(showLicence, (closed) => [
      ...pick(closed, 'first-aid', ['Yes']),
      ...pick(closed, 'night crossing', ['No']),
    ]);
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 1, left: 2 });
    expect(asked[0]?.find(({ question }) => question.includes('first-aid'))).toMatchObject({
      choices: ['Yes', 'No'],
      many: false,
    });
    const { elements } = await driver.read();
    const named = (words: string) => elements.find(({ label }) => label.includes(words));
    expect(named('first-aid')).toMatchObject({ value: 'ticked', newWords: true });
    expect(named('night crossing')).toMatchObject({ guarded: true });
    expect(named('night crossing')).not.toHaveProperty('theirs');
    expect(named('boatmaster')).toMatchObject({ guarded: true, theirs: true });
  });

  it('stops for a box their resume says no to where the form needs it ticked', async () => {
    const { driver } = picking(
      () => {
        show(LICENCE);
        const night = document.querySelector<HTMLInputElement>('[name="night"]');
        if (night !== null) night.required = true;
      },
      (closed) => pick(closed, 'night crossing', ['No']),
    );
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 0, left: 3 });
    const { elements } = await driver.read();
    const night = elements.find(({ label }) => label.includes('night crossing'));
    expect(night).toMatchObject({ guarded: true, theirs: true });
    expect(await driver.stopsFor?.()).toContainEqual({
      id: night?.id,
      words: 'I have crewed a night crossing',
    });
  });

  it('asks what to stop for of the page’s plan, as code fills it, at the address read', async () => {
    show(lever);
    const where = lineTo(FRAME);
    const given: { questions: string[]; address: string }[] = [];
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: PERSON,
      wait: () => Promise.resolve(),
      asks: (steps, address) => {
        given.push({
          questions: steps.flatMap(({ by, field }) => (by === 'model' ? [field.label] : [])),
          address,
        });
        return Promise.resolve([{ id: 'e7', words: 'What draws you to working on the water?' }]);
      },
    });
    await driver.read();
    await driver.codeFirst();

    expect(await driver.stopsFor?.()).toEqual([
      { id: 'e7', words: 'What draws you to working on the water?' },
    ]);
    expect(given).toEqual([
      {
        questions: [
          'Which languages do you work in?',
          'What draws you to working on the water?',
          'Additional information',
        ],
        address: location.href,
      },
    ]);
    expect('stopsFor' in onLever().driver).toBe(false);
  });

  it('has no drafts to write where none are given, as the side panel’s run has none', () => {
    const { driver } = onLever();
    expect('draftFirst' in driver).toBe(false);
  });

  it('types a choice into a list of the form’s that shows its choices once opened', async () => {
    // A group's form asking which of its companies, in a list of its own that shows nothing yet.
    show(`
      <form>
        <label for="which">Which of our companies?</label>
        <input id="which" role="combobox" aria-expanded="false" aria-autocomplete="list" />
        <ul id="which-list" role="listbox" hidden></ul>
      </form>
    `);
    const input = document.querySelector<HTMLInputElement>('#which');
    const list = document.querySelector<HTMLUListElement>('#which-list');
    if (input === null || list === null) throw new Error('no list');
    input.addEventListener('input', () => {
      const words = input.value.toLowerCase();
      list.replaceChildren();
      for (const name of ['Harbour Ferries', 'Practice Studio']) {
        if (words === '' || !name.toLowerCase().includes(words)) continue;
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = name;
        option.addEventListener('click', () => {
          input.value = name;
          list.hidden = true;
          input.setAttribute('aria-expanded', 'false');
        });
        list.append(option);
      }
      list.hidden = list.children.length === 0;
      input.setAttribute('aria-controls', 'which-list');
      input.setAttribute('aria-expanded', String(!list.hidden));
    });
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: {
        ...PERSON,
        theirs: { applying: ['Harbour Ferries'], worked: [] },
        company: { name: 'Practice Studio', names: ['Practice Studio'] },
      },
      wait: () => Promise.resolve(),
    });
    const read = await driver.read();
    const which = read.elements.find(({ label }) => label.includes('Which of our companies?'));
    expect(which).toMatchObject({ role: 'combobox' });

    // The form names its own choices, so a company among them is no leftover.
    expect(await driver.fill(which?.id ?? '', 'Harbour Ferries')).toMatchObject({ done: true });
    expect(input.value).toBe('Harbour Ferries');
  });

  it('marks new words: the model’s draft, and anything typed, but not what code put in', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    // Code acts on the page as last read, as the loop has it.
    await driver.read();
    expect(await driver.codeFirst()).toBeGreaterThan(0);
    const before = await driver.read();
    const why = before.elements.find(({ label }) => label.includes('working on the water?'));
    // Typed by someone, words the profile doesn't hold.
    const email = page.querySelector<HTMLInputElement>('[name="email"]');
    await driver.fill(why?.id ?? '', 'I grew up working the ferries.');

    const named = (after: typeof before, words: string) =>
      after.elements.find(({ label }) => label.includes(words));
    const filled = await driver.read();
    if (email) {
      email.value = 'someone.else@example.com';
      email.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const typed = await driver.read();

    expect(before.elements.filter(({ newWords }) => newWords === true)).toEqual([]);
    expect(named(filled, 'working on the water?')?.newWords).toBe(true);
    // Code's own words, from the profile, are the person's: not new.
    expect(named(filled, 'Full name')).toMatchObject({ value: 'Linnea Haverkamp' });
    expect(named(filled, 'Full name')).not.toHaveProperty('newWords');
    expect(named(filled, 'Email')).toMatchObject({ value: 'linnea.h@example.com' });
    expect(named(filled, 'Email')).not.toHaveProperty('newWords');
    expect(named(typed, 'Email')).toMatchObject({
      value: 'someone.else@example.com',
      newWords: true,
    });
  });

  it('holds a form with the model’s draft for the person in auto-submit, and sends nothing', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    answerTheirs(shown);
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const { elements } = await page.read();
    const why = elements.find(({ label }) => label.includes('working on the water?'))?.id;
    const submit = elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'fill', id: why, value: 'I grew up working the ferries.' }),
      step({ action: 'click', id: submit }),
    ]);

    const run = await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    expect(run.ending).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', action: { action: 'click', id: submit } },
    });
    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(0);
  });

  it('holds a form in auto-submit where the model chose an answer their profile and saved answers don’t hold, and sends nothing', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    answerTheirs(shown);
    askAlso(shown);
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const { elements } = await page.read();
    const idOf = (words: string) => elements.find(({ label }) => label.includes(words))?.id;
    const submit = elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'fill', id: idOf('Which office'), value: 'Old Town' }),
      step({ action: 'click', id: submit }),
    ]);

    const run = await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    expect(run.ending).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', action: { action: 'click', id: submit }, held: 'new-words' },
    });
    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(0);
  });

  it('holds the model’s choice in auto-submit though the form draws it again as its own at once', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    answerTheirs(shown);
    askAlso(shown);
    // A form that draws the list again as it's chosen, the choice now in its markup.
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
      fill: async (id, value) => {
        const outcome = await driver.fill(id, value);
        for (const option of shown.querySelectorAll<HTMLOptionElement>('[name="office"] option')) {
          option.defaultSelected = option.selected;
        }
        return outcome;
      },
    };
    const { elements } = await page.read();
    const office = elements.find(({ label }) => label.includes('Which office'))?.id;
    const submit = elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'fill', id: office, value: 'Old Town' }),
      step({ action: 'click', id: submit }),
    ]);

    const run = await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    expect(run.ending).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', held: 'new-words' },
    });
    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(0);
  });

  it('marks a choice no profile or saved answer made as new, but not a box agreeing to the employer’s terms, nor the person’s own answer to a question only they answer', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    askAlso(shown);
    await driver.read();
    expect(await driver.codeFirst()).toBeGreaterThan(0);
    const before = await driver.read();
    const named = (after: typeof before, words: string) =>
      after.elements.find(({ label }) => label.includes(words));
    expect(before.elements.filter(({ newWords }) => newWords === true)).toEqual([]);

    await driver.fill(named(before, 'Which office')?.id ?? '', 'Old Town');
    await driver.fill(named(before, 'privacy policy')?.id ?? '', 'ticked');
    answerTheirs(shown);
    const after = await driver.read();

    expect(named(after, 'Which office')).toMatchObject({
      value: 'Old Town',
      came: { from: 'new' },
      newWords: true,
    });
    expect(named(after, 'privacy policy')).toMatchObject({
      value: 'ticked',
      came: { from: 'new' },
    });
    expect(named(after, 'privacy policy')).not.toHaveProperty('newWords');
    expect(named(after, 'legally authorised')).toMatchObject({ came: { from: 'new' } });
    expect(named(after, 'legally authorised')).not.toHaveProperty('newWords');
    expect(named(after, 'need sponsorship')).not.toHaveProperty('newWords');
  });

  it('sends a form in auto-submit where the model only ticked a box agreeing to the employer’s terms', async () => {
    const { page: shown, driver } = onLever(() => Promise.resolve());
    asksNothingNew(shown);
    answerTheirs(shown);
    askAlso(shown);
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const { elements } = await page.read();
    const terms = elements.find(({ label }) => label.includes('privacy policy'))?.id;
    const submit = elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'fill', id: terms, value: 'ticked' }),
      step({ action: 'click', id: submit }),
      step({ action: 'click', id: submit }),
    ]);

    await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(1);
  });

  it('says where each answer came from: their profile, “answer once”, an answer kept from a form and its company, or new (SPEC 2.4)', async () => {
    const kept: Answers = {
      ...PERSON,
      kept: [
        {
          question: 'What draws you to working on the water?',
          words: 'Harbour Ferries runs the routes I grew up on, and I want to keep them running.',
          company: 'Harbour Ferries',
          entryId: 'answer-water',
        },
      ],
      company: { name: 'Practice Studio', names: ['Practice Studio'] },
    };
    const noted: { question: string; entryId: string }[] = [];
    const { page, driver } = onLever(
      () => Promise.resolve(),
      kept,
      (filled) => Promise.resolve(noted.push(filled)),
    );
    await driver.read();
    expect(await driver.codeFirst()).toBeGreaterThan(0);
    // The kept answer put in names its entry, for the entry to name the application.
    expect(noted).toEqual([
      { question: 'What draws you to working on the water?', entryId: 'answer-water' },
    ]);
    // The person's own choices, and words typed that fillfree doesn't hold.
    answerTheirs(page);
    const org = (await driver.read()).elements.find(({ label }) => label === 'Current company');
    await driver.fill(org?.id ?? '', 'Pier Cafe');

    const { elements } = await driver.read();
    const named = (words: string) => elements.find(({ label }) => label.includes(words));

    expect(named('Full name')?.came).toEqual({ from: 'profile' });
    expect(named('Email')?.came).toEqual({ from: 'profile' });
    expect(named('When could you start?')?.came).toEqual({ from: 'saved' });
    expect(named('working on the water?')?.came).toEqual({
      from: 'kept',
      company: 'Harbour Ferries',
    });
    expect(named('legally authorised')?.came).toEqual({ from: 'new' });
    expect(named('Current company')).toMatchObject({ came: { from: 'new' }, newWords: true });
    // Nothing in it, nothing to say.
    expect(named('Phone')).not.toHaveProperty('came');

    // Words typed are code's only as they are: in other letters, they're new. And what the
    // person can't change says nothing.
    const fullName = page.querySelector<HTMLInputElement>('[name="name"]');
    if (fullName) {
      fullName.value = 'linnea haverkamp';
      fullName.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const email = page.querySelector<HTMLInputElement>('[name="email"]');
    if (email) email.disabled = true;
    const after = (await driver.read()).elements;
    expect(after.find(({ label }) => label.includes('Full name'))).toMatchObject({
      came: { from: 'new' },
      newWords: true,
    });
    expect(after.find(({ label }) => label.includes('Email'))).not.toHaveProperty('came');
  });

  it('knows a job’s answers for the profile’s by the job its group names, whatever its number', async () => {
    show(`<form><fieldset><legend>Work Experience 1</legend>
      <label>Job Title <input type="text" value="Deckhand"></label>
      <label>Company <input type="text" value="Coastal Crossings"></label>
      <label>From <input type="text" placeholder="MM/YYYY" value="01/2020"></label>
      <label>To <input type="text" placeholder="MM/YYYY" value="12/2024"></label></fieldset>
      <button>Submit application</button></form>`);
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: SAILOR,
      wait: () => Promise.resolve(),
    });

    const { elements } = await driver.read();

    // "12/2024" is when the first of the profile's jobs began, not when this one ended.
    expect(
      elements.flatMap(({ label, came }) => (came === undefined ? [] : [[label, came.from]])),
    ).toEqual([
      ['Work Experience 1: Job Title', 'profile'],
      ['Work Experience 1: Company', 'profile'],
      ['Work Experience 1: From', 'profile'],
      ['Work Experience 1: To', 'new'],
    ]);
  });

  it('shows the model a self-ID question code answered as answered, never what it holds', async () => {
    show(greenhouse);
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: {
        ...PERSON,
        saved: [...PERSON.saved, { topic: 'gender', choice: 'woman' }],
        heard: heardOn('greenhouse'),
      },
      wait: () => Promise.resolve(),
    });
    const model = scriptedProvider([step({ action: 'stop', reason: 'Everything I can is in.' })]);

    await runAgent({ goal: GOAL, page: driver, model, budget: BUDGET });

    const gender = (await driver.read()).elements.find(({ label }) => label === 'Gender');
    expect(gender).toMatchObject({ value: 'Female', guarded: true, withheld: true });
    const sent = JSON.stringify(model.requests);
    expect(sent).toContain(`${gender?.id ?? ''} combobox \\"Gender\\" (the person's, answered)`);
    expect(sent).not.toContain('Female');
  });

  it('says a list that shows its choices only once opened holds code’s answer only where code chose what it holds, in this run or one before, and else a new one', async () => {
    show(greenhouse);
    const where = lineTo(FRAME);
    const answers: Answers = {
      ...PERSON,
      saved: [...PERSON.saved, { topic: 'gender', choice: 'woman' }],
      heard: heardOn('greenhouse'),
    };
    const driving = (answeredAt?: () => Promise<readonly Answered[]>) =>
      drivenPage({
        locate: () => Promise.resolve(where),
        answers,
        wait: () => Promise.resolve(),
        ...(answeredAt === undefined ? {} : { answeredAt }),
      });
    const filling = driving();
    await filling.read();
    expect(await filling.codeFirst()).toBeGreaterThan(0);
    const named = (elements: readonly AgentElement[], words: string) =>
      elements.find(({ label }) => label.startsWith(words));
    const heard = "Practice Studio's own site";

    // Read closed, each list shows only the choice it holds: the run chose it once open.
    const { elements } = await filling.read();
    expect(named(elements, 'Gender')).toMatchObject({ value: 'Female', came: { from: 'saved' } });
    expect(named(elements, 'How did you hear')).toMatchObject({
      value: heard,
      came: { from: 'job' },
    });
    // A run carried on later knows it from the record the first one kept.
    const kept = [
      { question: 'Gender', answer: 'Female', came: { from: 'saved' as const } },
      {
        question: 'How did you hear about this job?',
        answer: 'A job board',
        came: { from: 'job' as const },
      },
    ];
    const later = (await driving(() => Promise.resolve(kept)).read()).elements;
    expect(named(later, 'Gender')).toMatchObject({ came: { from: 'saved' } });
    // One that holds another choice than code made, as the record has it, is new.
    expect(named(later, 'How did you hear')).toMatchObject({ value: heard, came: { from: 'new' } });
    // With nothing known of what code chose, a list's choice is new, though code might have
    // chosen it: whether it would, among choices that aren't shown, can't be told.
    const unknown = (await driving().read()).elements;
    expect(named(unknown, 'Gender')).toMatchObject({ value: 'Female', came: { from: 'new' } });
    // A record that can't be read is none: the run's own choices still count.
    show(greenhouse);
    const fresh = lineTo('greenhouse-again');
    const unread = drivenPage({
      locate: () => Promise.resolve(fresh),
      answers,
      wait: () => Promise.resolve(),
      answeredAt: () => Promise.reject(new Error('The database is shut.')),
    });
    await unread.read();
    expect(await unread.codeFirst()).toBeGreaterThan(0);
    expect(named((await unread.read()).elements, 'Gender')).toMatchObject({
      came: { from: 'saved' },
    });
  });

  it('sends a form in auto-submit whose open question went in from what they kept, as they approved it but for the company’s name (SPEC 2.4)', async () => {
    // A queue's fill: what they approved for the question at another company, kept.
    const kept: Answers = {
      ...PERSON,
      kept: [
        {
          question: 'What draws you to working on the water?',
          words: 'Harbour Ferries runs the routes I grew up on, and I want to keep them running.',
          company: 'Harbour Ferries',
        },
      ],
      company: { name: 'Practice Studio', names: ['Practice Studio'] },
    };
    const { page: shown, driver } = onLever(() => Promise.resolve(), kept);
    asksNothingNew(shown);
    answerTheirs(shown);
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const submit = (await page.read()).elements.find(({ submits }) => submits === true)?.id;
    const model = scriptedProvider([
      step({ action: 'click', id: submit }),
      step({ action: 'click', id: submit }),
    ]);

    const run = await runAgent({ goal: GOAL, page, model, budget: BUDGET, policy: AUTO });

    expect(run.ending).toEqual({ why: 'paused', pause: { why: 'submit-unclear' } });
    const site = window as unknown as { practiceStudio: { submissions: number } };
    expect(site.practiceStudio.submissions).toBe(1);
    const why = (await driver.read()).elements.find(({ label }) =>
      label.includes('working on the water?'),
    );
    expect(why).toMatchObject({
      value: 'Practice Studio runs the routes I grew up on, and I want to keep them running.',
    });
    expect(why).not.toHaveProperty('newWords');
  });

  it('waits for a page still drawing its form, as a posting can for over 16 seconds', async () => {
    let looks = 0;
    let drawn: ChildNode[] = [];
    const { driver } = onLever(() => {
      looks += 1;
      if (looks === 3) document.body.replaceChildren(...drawn);
      return Promise.resolve();
    });
    drawn = [...document.body.childNodes];
    document.body.replaceChildren();

    const { elements } = await driver.read();

    expect(looks).toBe(3);
    expect(elements.find(({ submits }) => submits === true)?.label).toBe('Submit application');
  });

  it('reads the form’s own sentence asking applicants not to use AI, where it has one (SPEC 2.4)', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    expect((await driver.read()).asksNoAi).toBeUndefined();

    const box = page.querySelector('textarea');
    if (box === null) throw new Error('The stand-in has no long answer.');
    const hint = page.createElement('p');
    hint.id = 'no-ai-hint';
    hint.textContent = 'Do not use AI tools to write your answers.';
    box.before(hint);
    box.setAttribute('aria-describedby', hint.id);

    expect((await driver.read()).asksNoAi).toBe('Do not use AI tools to write your answers.');
  });

  it('tells the application’s submit from a newsletter’s under it', async () => {
    const { page, driver } = onLever(() => Promise.resolve());
    page.body.insertAdjacentHTML(
      'beforeend',
      '<form><label>Your email <input type="email"></label><button>Subscribe</button></form>',
    );

    const { elements } = await driver.read();

    expect(elements.find(({ label }) => label === 'Subscribe')).toMatchObject({
      submits: true,
      apart: true,
    });
    expect(submitOf(elements)?.label).toBe('Submit application');
  });

  it('asked to keep filling, asks for nothing beside the application, nor what’s rightly left empty', async () => {
    const job = (place: number) => `<fieldset><legend>Work Experience ${String(place)}</legend>
      <label>Company <input type="text"></label>
      <label><input type="checkbox"> I currently work here</label>
      <label>To <input type="text" placeholder="MM/YYYY"></label></fieldset>`;
    show(`<header><label>Search jobs <input type="text"></label></header>
      <form>${job(1)}${job(2)}
        <label>Anything else for us? <textarea></textarea></label>
        <button>Submit application</button></form>
      <footer><form><label>Your email <input type="email"></label>
        <button>Subscribe</button></form></footer>`);
    const where = lineTo(FRAME);
    const page = drivenPage({
      locate: () => Promise.resolve(where),
      answers: SAILOR,
      wait: () => Promise.resolve(),
    });
    const stop = step({ action: 'stop', reason: 'Nothing more to do.' });
    const model = scriptedProvider([stop]);

    const { ending } = await runAgent({ goal: GOAL, page, model, budget: BUDGET, every: true });

    expect(askedIn(ending)).toEqual(['Anything else for us?']);
    // Nor is its AI told they're still to fill.
    const told = JSON.stringify(model.requests[0]?.messages);
    expect(
      /Still empty on this page: [^\\]*\\"([^\\]*)\\"(?<more>,?)/u.exec(told)?.slice(1),
    ).toEqual(['Anything else for us?', '']);
    // The first job is the one they're in, the second one that ended.
    const { elements } = await page.read();
    expect(elements.filter(({ answered }) => answered === true).map(({ label }) => label)).toEqual([
      'Work Experience 1: To',
      'Work Experience 2: I currently work here',
    ]);
  });

  it('reads what may be pressed and what’s in the way, presses one, and watches a submit', async () => {
    const { page, driver } = onLever(() => Promise.resolve());

    const { elements, blocker } = await driver.read();
    const submit = elements.find(({ submits }) => submits === true);
    const accept = elements.find(({ label }) => label === 'Accept');

    expect(blocker).toBeUndefined();
    expect(submit?.label).toBe('Submit application');
    expect(await driver.click(accept?.id ?? '')).toEqual({ done: true });
    expect(await driver.click('e999')).toEqual({
      done: false,
      why: 'it is no longer on the page',
    });
    // The stand-in shows nothing after a submit, so it can't be told: watched, then unknown.
    page.querySelector<HTMLButtonElement>('#visible-submit')?.click();
    expect(await driver.sent()).toBe('unknown');
  });
});

describe('the agent’s page, telling of its new answers', () => {
  /** Hears each, as its question and what the field held after it, once that's known. */
  function hearing() {
    const heard: [string, string | boolean | undefined][] = [];
    const told: NewAnswer = ({ label }, outcome) => {
      heard.push([label, outcome?.done === true ? outcome.value : outcome?.done]);
    };
    return { heard, told };
  }
  const LANGUAGES = 'Which languages do you work in?';
  const OFFICE = 'Which office would you work from?';
  const WATER = 'What draws you to working on the water?';

  it('tells of each pick, draft and total of years as it goes in, and what the page holds after', async () => {
    const { heard, told } = hearing();
    const { driver } = leverPicking((closed) => [
      ...pick(closed, 'languages', ['English', 'Swedish']),
      ...pick(closed, 'office', ['Old Town']),
    ]);
    await driver.read();
    await driver.pickFirst?.(undefined, told);
    expect(heard).toEqual([
      [LANGUAGES, undefined],
      [LANGUAGES, 'English\nSwedish'],
      [OFFICE, undefined],
      [OFFICE, 'Old Town'],
    ]);

    show(lever);
    const where = lineTo(FRAME);
    const drafting = drivenPage({
      locate: () => Promise.resolve(where),
      answers: PERSON,
      drafts: ([one]) =>
        Promise.resolve([{ id: one?.id ?? '', words: 'I grew up on the crossing.' }]),
    });
    await drafting.read();
    const drafts = hearing();
    await drafting.draftFirst?.(undefined, drafts.told);
    expect(drafts.heard).toEqual([
      [WATER, undefined],
      [WATER, 'I grew up on the crossing.'],
    ]);

    const years = namingJobs(showRoleYears, ['x1', 'x2']);
    await years.driver.read();
    const totals = hearing();
    await years.driver.pickFirst?.(undefined, totals.told);
    expect(totals.heard.map(([, held]) => held)).toEqual([undefined, '3-5 years', undefined, '4']);
  });

  it('tells what a field holds as the page is then read to, whatever kind it is', async () => {
    const { driver } = leverPicking((closed) => pick(closed, 'languages', ['English', 'Swedish']));
    const remembered = { newWords: false };
    const fresh = newWordsIn(remembered);
    const { elements } = await driver.read();
    await driver.pickFirst?.(undefined, fresh.putting);
    for (const [words, value] of [
      ['working on the water?', 'I grew up  on the\ncrossing.'],
      ['privacy policy', 'yes'],
      ['Which crossing', 'Night crossings'],
    ] as const) {
      const field = elements.find(({ label }) => label.includes(words));
      if (field === undefined) throw new Error(`no field "${words}"`);
      fresh.putting(field, await driver.fill(field.id, value));
    }
    expect(remembered.newWords).toBe(true);

    // The page as it is then, were none of them new: each is found, and all are let go.
    const after = await driver.read();
    fresh.read(after.elements.map((element) => ({ ...element, newWords: false })));

    expect(remembered.newWords).toBe(false);
  });

  it('says one the page didn’t take, and one it moved on from only as it goes in', async () => {
    show(lever);
    askAlso(document);
    const base = lineTo(FRAME);
    const answers: unknown[] = [];
    const filling: Transport = (envelope) =>
      (envelope as { type: string }).type === 'fillField' && answers.length > 0
        ? Promise.resolve(answers.shift())
        : base.transport(envelope);
    const driver = drivenPage({
      locate: () =>
        Promise.resolve({ ...base, transport: filling, form: formIn(0, base.frame, filling) }),
      answers: PERSON,
      wait: () => Promise.resolve(),
      picks: (closed) =>
        Promise.resolve([
          ...pick(closed, 'languages', ['English']),
          ...pick(closed, 'office', ['Old Town']),
        ]),
    });
    await driver.read();
    // The first is turned down, and the page is gone before it says what came of the second.
    answers.push({ ok: true, value: { done: false, why: 'refused' } }, undefined);
    const { heard, told } = hearing();

    expect(await driver.pickFirst?.(undefined, told)).toEqual({ filled: 0, left: 0 });

    expect(heard).toEqual([
      [LANGUAGES, undefined],
      [LANGUAGES, false],
      [OFFICE, undefined],
    ]);
  });

  it('holds the submit for an answer whose own press took the form on to its last step', async () => {
    show(`
      <form>
        <fieldset id="step"><legend>Have you crewed a night crossing?</legend>
          <button type="button" aria-pressed="false">Yes</button>
          <button type="button" aria-pressed="false">No</button>
        </fieldset>
        <script>
          for (const each of document.querySelectorAll('#step button')) {
            each.addEventListener('click', () => {
              document.getElementById('step').outerHTML = '<button>Submit application</button>';
            });
          }
        </script>
      </form>`);
    let sent = 0;
    document.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      sent += 1;
    });
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: PERSON,
      wait: () => Promise.resolve(),
    });
    // As on Lever's own address, where it may send.
    const page: AgentPage = {
      ...driver,
      read: async () => ({ ...(await driver.read()), address: LEVER }),
    };
    const remembered: Remembered = { newWords: false };
    /** A run for one turn that does what the model says to the one with these words. */
    const turn = async (words: string, action: object) => {
      const { elements } = await page.read();
      const id = elements.find(({ label }) => label.includes(words))?.id;
      return runAgent({
        goal: GOAL,
        page,
        model: scriptedProvider([step({ ...action, id })]),
        budget: { ...BUDGET, turns: 1 },
        policy: AUTO,
        remembered,
      });
    };

    const { log } = await turn('night crossing', { action: 'fill', value: 'Yes' });
    // The step's gone before its button can say it's pressed, so it's told as turned down.
    expect(log[0]?.outcome).toMatchObject({ done: false, refused: true });
    const { ending } = await turn('Submit application', { action: 'click' });

    expect(ending).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', held: 'new-words' },
    });
    expect(sent).toBe(0);
  });

  it('counts the picks that went in before the page moved on', async () => {
    show(lever);
    askAlso(document);
    const base = lineTo(FRAME);
    let fills = 0;
    const filling: Transport = (envelope) => {
      if ((envelope as { type: string }).type === 'fillField') fills += 1;
      return fills > 1 ? Promise.resolve(undefined) : base.transport(envelope);
    };
    const driver = drivenPage({
      locate: () =>
        Promise.resolve({ ...base, transport: filling, form: formIn(0, base.frame, filling) }),
      answers: PERSON,
      wait: () => Promise.resolve(),
      picks: (closed) =>
        Promise.resolve([
          ...pick(closed, 'languages', ['English']),
          ...pick(closed, 'office', ['Old Town']),
        ]),
    });
    await driver.read();

    expect(await driver.pickFirst?.()).toEqual({ filled: 1, left: 0 });
  });
});

describe('the agent’s page, as pages move on', () => {
  const now = () => Promise.resolve();

  it('finds its form again in a new frame once the one it had stops answering', async () => {
    show(lever);
    let moved = false;
    const first = lineTo('frame-first', () => moved);
    const second = lineTo('frame-second');
    let looked = 0;
    const driver = drivenPage({
      locate: () => {
        looked += 1;
        return Promise.resolve(moved ? second : first);
      },
      answers: PERSON,
      wait: now,
    });
    const before = await driver.read();

    // The page moves on, as a submit or a link can take it: the old frame answers nothing.
    moved = true;
    const after = await driver.read();

    expect(looked).toBe(2);
    expect(after.elements.map(({ label }) => label)).toEqual(
      before.elements.map(({ label }) => label),
    );
    expect(await driver.scroll('down')).toEqual({ done: true });
  });

  it('never sends a press again to the page it took the page on to', async () => {
    show(lever);
    let moved = false;
    const first = lineTo('frame-first', () => moved);
    const second = lineTo('frame-second');
    const asked: string[] = [];
    const watched: Where = {
      ...second,
      transport: (envelope) => {
        asked.push((envelope as { type: string }).type);
        return second.transport(envelope);
      },
    };
    // The first frame takes a press, and the page moves on before its answer comes back.
    const pressing: Where = {
      ...first,
      transport: (envelope) => {
        if ((envelope as { type: string }).type !== 'pressAction') return first.transport(envelope);
        moved = true;
        return Promise.resolve(undefined);
      },
    };
    const driver = drivenPage({
      locate: () => Promise.resolve(moved ? watched : pressing),
      answers: PERSON,
      wait: now,
    });
    const { elements } = await driver.read();
    const next = elements.find(({ role }) => role === 'button')?.id ?? '';

    expect(await driver.click(next)).toEqual({
      done: false,
      why: 'the page moved on as it was done, so whether it took is not known',
      movedOn: true,
    });
    expect(asked).not.toContain('pressAction');
    // The new page is read next, from its own frame.
    expect((await driver.read()).elements.length).toBeGreaterThan(0);
    expect(asked).toContain('readPage');
  });

  it('does nothing more on the new page once the page moves on in a page’s fills, until it’s read', async () => {
    show(lever);
    let moved = false;
    const base = lineTo('frame-first', () => moved);
    // The first frame takes a fill, and the page moves on before its answer comes back.
    const filling: Transport = (envelope) => {
      if ((envelope as { type: string }).type !== 'fillField') return base.transport(envelope);
      moved = true;
      return Promise.resolve(undefined);
    };
    const first: Where = { ...base, transport: filling, form: formIn(0, base.frame, filling) };
    const second = lineTo('frame-second');
    const asked: string[] = [];
    const watched: Where = {
      ...second,
      transport: (envelope) => {
        asked.push((envelope as { type: string }).type);
        return second.transport(envelope);
      },
    };
    const driver = drivenPage({
      locate: () => Promise.resolve(moved ? watched : first),
      answers: PERSON,
      wait: now,
    });
    const { elements } = await driver.read();
    const [one, two] = elements.filter(({ role }) => role === 'text');
    const movedOn = {
      done: false,
      why: 'the page moved on as it was done, so whether it took is not known',
      movedOn: true,
    };

    // As a page's fills go in one after another in one call, with no read between.
    expect(await driver.fill(one?.id ?? '', 'Harbour')).toEqual(movedOn);
    expect(await driver.fill(two?.id ?? '', 'Pilot')).toEqual(movedOn);
    expect(await driver.click(two?.id ?? '')).toEqual(movedOn);

    expect(asked).toEqual([]);
    await driver.read();
    expect(asked).toContain('readPage');
  });

  it('reads a page whole from one frame, though it moves on partway through the read', async () => {
    show(lever);
    let moved = false;
    const base = lineTo('frame-first', () => moved);
    // The first frame answers for its fields and buttons, then the page moves on.
    const first: Where = {
      ...base,
      transport: (envelope) => {
        if ((envelope as { type: string }).type !== 'readBlocker') return base.transport(envelope);
        moved = true;
        show(greenhouse);
        return Promise.resolve(undefined);
      },
    };
    let second: Where | undefined;
    const driver = drivenPage({
      locate: () => Promise.resolve(moved ? (second ??= lineTo('frame-second')) : first),
      answers: PERSON,
      wait: now,
    });

    const { elements } = await driver.read();

    const labels = elements.map(({ label }) => label);
    expect(labels).toContain('First Name');
    expect(labels).not.toContain('GitHub URL');
  });

  it('goes to another page as the panel takes the tab there, and reads the form there', async () => {
    show(lever);
    const went: string[] = [];
    let page = 'lever';
    const driver = drivenPage({
      locate: () => Promise.resolve(lineTo(`frame-${page}`)),
      answers: PERSON,
      navigate: (url) => {
        went.push(url);
        show(greenhouse);
        page = 'greenhouse';
        return Promise.resolve({ done: true });
      },
      wait: now,
    });
    expect((await driver.read()).elements.some(({ label }) => label === 'GitHub URL')).toBe(true);

    expect(await driver.goTo(GREENHOUSE)).toEqual({ done: true });
    const there = await driver.read();

    expect(went).toEqual([GREENHOUSE]);
    expect(there.elements.some(({ label }) => label === 'First Name')).toBe(true);
    expect(there.elements.some(({ label }) => label === 'GitHub URL')).toBe(false);
  });

  it('says a page with no form of fillfree’s has nothing on it, once it has waited, and fills nothing', async () => {
    let looked = 0;
    const driver = drivenPage({
      locate: () => {
        looked += 1;
        return Promise.resolve(undefined);
      },
      answers: PERSON,
      wait: now,
    });

    expect(await driver.read()).toEqual({ address: '', elements: [] });
    expect(looked).toBeGreaterThan(1);
    expect(await driver.codeFirst()).toBe(0);
    expect(await driver.goTo(GREENHOUSE)).toEqual({
      done: false,
      why: 'this run cannot go to another page',
    });
  });
});

describe('what the agent’s runs put into the page, for an undo', () => {
  const now = () => Promise.resolve();
  const RESUME = { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' };
  const WHY = 'What draws you to working on the water?';

  /** The record as a tab's first run is given it. */
  const none = (): Puts => ({ address: '', put: [], added: [] });

  /** The Lever stand-in, driven with a record of what goes in, from a form found at `locate`. */
  function keeping(puts: Puts, locate: () => Promise<Where>, answers: Answers = PERSON) {
    return drivenPage({ locate, answers, puts, wait: now });
  }

  it('keeps each fill and file that goes in, in order, at the page’s address', async () => {
    show(lever);
    const puts = none();
    const where = lineTo(FRAME);
    const driver = keeping(puts, () => Promise.resolve(where), { ...PERSON, resume: RESUME });
    const { address, elements } = await driver.read();
    await driver.codeFirst();
    const why = elements.find(({ label }) => label.includes(WHY))?.id ?? '';
    await driver.fill(why, 'I grew up working the ferries.');
    // Refused, as there's no such field: nothing went in, so nothing's kept.
    await driver.fill('e999', 'Anything');

    const idOf = (words: string) => elements.find(({ label }) => label === words)?.id;
    expect(puts).toEqual({
      address,
      put: [
        [idOf('Resume/CV'), 'linnea-haverkamp.pdf'],
        [idOf('Full name'), 'Linnea Haverkamp'],
        [idOf('Email'), 'linnea.h@example.com'],
        [idOf('When could you start?'), 'In two weeks'],
        [why, 'I grew up working the ferries.'],
      ],
      added: [],
    });
  });

  it('puts in every job and school on a form that takes them one at a time, each kept and told whole', async () => {
    show(lever);
    const form = formInTurn();
    const puts = none();
    const where = { ...lineTo(FRAME), form: form.page };
    const driver = keeping(puts, () => Promise.resolve(where), IN_TURN);
    await driver.read();
    const told: CodeFill[] = [];

    // The email, three jobs and a school.
    expect(await driver.codeFirst(undefined, (fill) => told.push(fill))).toBe(5);

    expect(form.isIn('Experience')).toEqual([
      'Harbour Pilot / Practice Studio',
      'Deckhand / Ystad Ferries',
      'Cook / Kelpline',
    ]);
    expect(told).toEqual([
      { topic: 'email', from: 'profile' },
      { topic: 'work-history', from: 'added', words: 'Cook, Kelpline', check: [] },
      {
        topic: 'work-history',
        from: 'added',
        words: 'Deckhand, Ystad Ferries',
        check: ['Start date'],
      },
      { topic: 'work-history', from: 'added', words: 'Harbour Pilot, Practice Studio', check: [] },
      {
        topic: 'education-history',
        from: 'added',
        words: 'Example Maritime Academy',
        check: [],
      },
    ]);
    // Each taken out whole, not by the fields it went in through, which are gone with it.
    expect(puts.put).toEqual([['email', 'linnea.h@example.com']]);
    expect(puts.added.map(({ words }) => words)).toEqual([
      'Cook, Kelpline',
      'Deckhand, Ystad Ferries',
      'Harbour Pilot, Practice Studio',
      'Example Maritime Academy',
    ]);
    // With all of them in, the next turn's fill does nothing more.
    expect(await driver.codeFirst()).toBe(0);
  });

  it('keeps one the person had begun as theirs, and one a turn before began as its own', async () => {
    show(lever);
    const form = formInTurn({ needs: ['Title', 'Industry'] });
    const puts = none();
    const where = { ...lineTo(FRAME), form: form.page };
    const driver = keeping(puts, () => Promise.resolve(where), IN_TURN);
    await driver.read();
    const industry = () => {
      const [, , each] = form.opened.Experience ?? [];
      if (each !== undefined) each.value = 'Shipping';
    };
    form.open('Experience', { Title: 'Cook' });
    industry();
    await driver.codeFirst();
    // The cook's is in, and the deckhand's is left open for its industry.
    expect(form.isIn('Experience')).toEqual(['Cook / Kelpline']);
    expect(puts.added.map(({ words }) => words)).toEqual(['Example Maritime Academy']);

    industry();
    puts.put.push([form.opened.Experience?.[2]?.id ?? '', 'Shipping']);
    await driver.codeFirst();

    expect(puts.added.map(({ words }) => words)).toEqual([
      'Example Maritime Academy',
      'Deckhand, Ystad Ferries',
    ]);
  });

  /** The stand-in, driven at a watched run's pace with a record of what goes in, and its waits. */
  function watched(puts: Puts) {
    show(lever);
    const waited: number[] = [];
    const where = lineTo(FRAME);
    const driver = drivenPage({
      locate: () => Promise.resolve(where),
      answers: PERSON,
      puts,
      pace: 90,
      wait: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });
    return { driver, paced: () => waited.filter((ms) => ms === 90).length };
  }

  it('says so as the record starts on a page, and as each goes in, code’s at the run’s pace', async () => {
    const told: number[] = [];
    const puts: Puts = { ...none(), changed: () => told.push(puts.put.length) };
    const { driver, paced } = watched(puts);

    await driver.read();
    expect(told).toEqual([0]);
    expect(await driver.codeFirst()).toBe(3);
    expect(told).toEqual([0, 1, 2, 3]);
    expect(paced()).toBe(3);
  });

  it('says what each field code fills is about, and where its answer came from', async () => {
    show(lever);
    const where = lineTo(FRAME);
    const driver = keeping(none(), () => Promise.resolve(where), {
      ...PERSON,
      resume: RESUME,
    });
    await driver.read();
    const told: CodeFill[] = [];

    expect(await driver.codeFirst(undefined, (fill) => told.push(fill))).toBe(4);
    expect(told).toEqual([
      { topic: 'resume', from: 'file' },
      { topic: 'full-name', from: 'profile' },
      { topic: 'email', from: 'profile' },
      { topic: 'start-date', from: 'saved' },
    ]);
  });

  it('stops what code fills between one field and the next', async () => {
    const stop = new AbortController();
    const puts = none();
    const { driver } = watched(puts);
    await driver.read();
    puts.changed = () => {
      stop.abort();
    };

    expect(await driver.codeFirst(stop.signal)).toBe(1);
    expect(puts.put).toHaveLength(1);
  });

  it('adds to what a run before put in on the page, and starts afresh on another', async () => {
    show(lever);
    const where = lineTo(FRAME);
    const { address } = await keeping(none(), () => Promise.resolve(where)).read();
    const before: [string, string][] = [['e90', 'Kept from the run before']];

    const same: Puts = { ...none(), address, put: [...before] };
    const driver = keeping(same, () => Promise.resolve(where));
    const why = (await driver.read()).elements.find(({ label }) => label.includes(WHY))?.id ?? '';
    await driver.fill(why, 'I grew up working the ferries.');
    expect(same.put).toEqual([...before, [why, 'I grew up working the ferries.']]);

    // A page at another address has IDs of its own: the run before's are no undo here.
    const other = { ...none(), address: 'https://jobs.lever.co/practice-studio/other/apply' };
    other.put.push(...before);
    await keeping(other, () => Promise.resolve(where)).read();
    expect(other).toEqual({ ...none(), address });
  });

  it('starts afresh once the page moves on, as each page’s IDs are its own', async () => {
    show(lever);
    let moved = false;
    const first = lineTo('frame-first', () => moved);
    const second = lineTo('frame-second');
    const puts = none();
    const driver = keeping(puts, () => Promise.resolve(moved ? second : first));
    const { elements } = await driver.read();
    const idOf = (words: string) => elements.find(({ label }) => label === words)?.id ?? '';
    await driver.fill(idOf(WHY), 'I grew up working the ferries.');
    expect(puts.put).toHaveLength(1);

    // The page moves on at the same address, as a form's next step can: its frame answers nothing.
    moved = true;
    await driver.read();

    expect(puts.put).toEqual([]);
    await driver.fill(idOf('Current company'), 'Harbour Ferries');
    expect(puts.put).toEqual([[idOf('Current company'), 'Harbour Ferries']]);
  });
});
