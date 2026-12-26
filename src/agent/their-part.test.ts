import { describe, expect, it } from 'vitest';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import type { AgentElement } from './action';
import { runAgent, type AgentPage, type Remembered, type RunEvent } from './loop';
import { DEFAULT_POLICY, MODES, type Policy } from './policy';
import { askAfresh, submitOf, theirPart } from './their-part';

/*
 * Where a run knows the form is done, whatever its model says of it, and asks the person each
 * thing once (DESIGN 6, "The end, read from the form").
 */

const ADDRESS = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const NAME: AgentElement = {
  id: 'e1',
  role: 'text',
  label: 'First name',
  value: 'Alex',
  required: true,
  came: { from: 'profile' },
};
const NOTICE: AgentElement = { id: 'e2', role: 'text', label: 'Notice period', required: true };
const PERMIT: AgentElement = {
  id: 'e3',
  role: 'choice',
  label: 'Do you have a work permit?',
  guarded: true,
  theirs: true,
};
const LINK: AgentElement = { id: 'e4', role: 'text', label: 'Portfolio link' };
const NEXT: AgentElement = { id: 'e8', role: 'button', label: 'Next' };
const SUBMIT: AgentElement = {
  id: 'e9',
  role: 'button',
  label: 'Submit application',
  submits: true,
};

/** A page with these on it, and what the run did there. */
function formOf(...given: AgentElement[]) {
  const elements = given.map((each) => ({ ...each }));
  const did: string[] = [];
  const done = (what: string) => {
    did.push(what);
    return Promise.resolve({ done: true } as const);
  };
  const page: AgentPage = {
    read: () =>
      Promise.resolve({ address: ADDRESS, elements: elements.map((each) => ({ ...each })) }),
    codeFirst: () => Promise.resolve(0),
    click: (id) => done(`click ${id}`),
    fill: (id) => done(`fill ${id}`),
    scroll: () => done('scroll'),
    goTo: () => done('go'),
    sent: () => Promise.resolve('sent'),
  };
  const answer = (id: string, value: string) => {
    const element = elements.find((each) => each.id === id);
    if (element === undefined) return;
    element.value = value;
    delete element.theirs;
  };
  const lock = (id: string) => {
    const element = elements.find((each) => each.id === id);
    if (element !== undefined) element.locked = true;
  };
  return { page, did, answer, lock };
}

/** A page as a run reads it. */
type Reads = Awaited<ReturnType<AgentPage['read']>>;

const step = (action: object): ScriptStep => ({ value: { step: action } });
const STOP = step({ action: 'stop', reason: 'The form is filled up to its submit button.' });
const PRESS = step({ action: 'click', id: SUBMIT.id });
const asks = (...ids: string[]) => step({ action: 'ask_user', ids, question: 'What is it?' });

/** Runs it with the model's turns, on what earlier runs remembered. */
async function run(
  page: AgentPage,
  turns: ScriptStep[],
  remembered: Remembered = { newWords: false },
  policy?: Policy,
  every?: boolean,
) {
  const events: RunEvent[] = [];
  const model = scriptedProvider(turns);
  const { ending, log } = await runAgent({
    goal: 'Fill the application.',
    page,
    model,
    budget: { turns: 20, ms: 60_000 },
    remembered,
    onEvent: (event) => events.push(event),
    ...(policy === undefined ? {} : { policy }),
    ...(every === undefined ? {} : { every }),
  });
  // Where it asks, the submit it asks at is told by itself.
  return ending.why === 'asked'
    ? {
        ending: { why: ending.why, ask: ending.ask },
        atSubmit: ending.atSubmit,
        log,
        events,
        model,
      }
    : { ending, atSubmit: undefined, log, events, model };
}

const asked = (...fields: AgentElement[]) => ({
  why: 'asked',
  ask: { fields: fields.map(({ id, label }) => ({ id, words: label })) },
});
const ready = (...left: AgentElement[]) => ({
  why: 'paused',
  pause: {
    why: 'ready-to-submit',
    action: { action: 'click', id: SUBMIT.id },
    ...(left.length === 0 ? {} : { left: left.map(({ id, label }) => ({ id, words: label })) }),
  },
  element: SUBMIT,
});
const stopped = { why: 'stopped', reason: 'The form is filled up to its submit button.' };

describe('the end of a run, read from the form', () => {
  it('is ready to submit where the model stops with every answer in, its reason told', async () => {
    const { page, did } = formOf(NAME, LINK, SUBMIT);

    const { ending, events } = await run(page, [STOP]);

    expect(ending).toEqual(ready());
    expect(events.at(-1)).toEqual({ is: 'stopped', reason: stopped.reason });
    expect(did).toEqual([]);
  });

  it('asks what the form still needs once, all at one stop, and is ready with what they skip', async () => {
    const box: AgentElement = {
      id: 'e5',
      role: 'checkbox',
      label: 'I agree to the terms',
      value: 'not ticked',
      required: true,
    };
    const locked: AgentElement = { ...NOTICE, id: 'e6', label: 'Reference', locked: true };
    const { page, answer, lock } = formOf(NAME, NOTICE, PERMIT, LINK, box, locked, SUBMIT);
    const remembered: Remembered = { newWords: false };

    const first = await run(page, [STOP], remembered);
    answer(PERMIT.id, 'Yes');
    const carried = await run(page, [STOP], remembered);
    const again = await run(page, [PRESS], remembered);
    lock(NOTICE.id);
    const since = await run(page, [STOP], remembered);

    // Not the link, which the form doesn't need, nor the one nobody can change.
    expect(first.ending).toEqual(asked(NOTICE, PERMIT, box));
    expect(carried.ending).toEqual(ready(NOTICE, box));
    expect(again.ending).toEqual(ready(NOTICE, box));
    // One the form has shut since isn't theirs to go back to.
    expect(since.ending).toEqual(ready(box));
  });

  it.each(MODES)(
    'asks at a press of the submit too, and never sends what they left empty: %s',
    async (mode) => {
      const { page, did, answer } = formOf(NAME, NOTICE, PERMIT, SUBMIT);
      const remembered: Remembered = { newWords: false };
      const policy: Policy = { mode, sentToday: 0, dailyCap: 10 };

      const first = await run(page, [PRESS], remembered, policy);
      answer(PERMIT.id, 'Yes');
      const carried = await run(page, [PRESS], remembered, policy);

      expect(first.ending).toEqual(asked(NOTICE, PERMIT));
      expect(carried.ending).toEqual(ready(NOTICE));
      expect(did).toEqual([]);
    },
  );

  /** A form of two steps, "Next" going on to the second; `again` is the tab back at the first. */
  function inSteps(...first: AgentElement[]) {
    const one = formOf(NAME, ...first, NEXT);
    const two = formOf({ ...NAME, id: 'e11', label: 'City', value: 'Oslo' }, SUBMIT);
    let at = one;
    const page: AgentPage = {
      ...two.page,
      read: () => at.page.read(),
      click: (id) => {
        if (id === NEXT.id) at = two;
        return at.page.click(id);
      },
    };
    const again = () => {
      at = one;
    };
    return { page, did: two.did, answer: one.answer, again };
  }

  it.each(['review-before-submit', 'auto-submit'] as const)(
    'never sends one with a question left empty on a step gone by, and says which: %s',
    async (mode) => {
      const bare: AgentElement = { ...PERMIT, id: 'e5', label: '' };
      const { page, did, answer, again } = inSteps(PERMIT, bare);
      const remembered: Remembered = { newWords: false };
      const policy: Policy = { mode, sentToday: 0, dailyCap: 10 };
      const next = step({ action: 'click', id: NEXT.id });
      const go = async (...turns: ScriptStep[]) =>
        (await run(page, turns, remembered, policy)).ending;

      expect(await go(asks(PERMIT.id))).toEqual(asked(PERMIT, bare));
      // Named by its words alone, as its place is on another step; one with none, by none.
      const left = [{ words: PERMIT.label }, { words: '' }];
      const theirs = { ...ready(), pause: { ...ready().pause, left } };
      expect(await go(next, PRESS)).toEqual(theirs);
      expect(await go(STOP)).toEqual(theirs);
      expect(did).toEqual([`click ${NEXT.id}`]);

      // Gone back to and answered, it's not left empty any more.
      again();
      answer(PERMIT.id, 'Yes');
      answer(bare.id, 'Yes');
      expect(await go(next, PRESS)).toEqual(mode === 'auto-submit' ? { why: 'sent' } : ready());
    },
  );

  it.each(['review-before-submit', 'auto-submit'] as const)(
    'never sends one they went on with by hand from a step they were asked on, until it’s read: %s',
    async (mode) => {
      const { page, did, answer, again } = inSteps(PERMIT);
      const remembered: Remembered = { newWords: false };
      const policy: Policy = { mode, sentToday: 0, dailyCap: 10 };
      const go = async (...turns: ScriptStep[]) =>
        (await run(page, turns, remembered, policy)).ending;

      expect(await go(asks(PERMIT.id))).toEqual(asked(PERMIT));
      // They press "Next" themselves: nothing says whether they answered it, so nothing's said of it.
      await page.click(NEXT.id);
      expect(await go(PRESS)).toEqual(ready());
      expect(await go(PRESS)).toEqual(ready());
      expect(did).toEqual([`click ${NEXT.id}`]);

      again();
      answer(PERMIT.id, 'Yes');
      expect(await go(step({ action: 'click', id: NEXT.id }), PRESS)).toEqual(
        mode === 'auto-submit' ? { why: 'sent' } : ready(),
      );
    },
  );

  it('asked to keep filling, asks what the form can do without too, once, but not what they skipped', async () => {
    const locked: AgentElement = { ...LINK, id: 'e6', label: 'Reference', locked: true };
    const box: AgentElement = { ...LINK, id: 'e7', role: 'checkbox', label: 'Write to me' };
    const { page, did } = formOf(NAME, NOTICE, LINK, box, locked, SUBMIT);
    const remembered: Remembered = { newWords: false };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

    expect((await run(page, [STOP], remembered, policy)).ending).toEqual(asked(NOTICE));
    expect((await run(page, [STOP], remembered, policy)).ending).toEqual(ready(NOTICE));
    const more = await run(page, [PRESS], remembered, policy, true);
    expect(more.ending).toEqual(asked(LINK, box));
    // All that's left is theirs, so it's over once they've dealt with these.
    expect(more.atSubmit).toMatchObject({ reached: true, left: [{ id: NOTICE.id }] });
    const last = await run(page, [PRESS], remembered, policy, true);
    expect(last.ending).toEqual(ready(NOTICE, LINK, box));
    expect(did).toEqual([]);
  });

  it('asks for nothing that’s answered by being empty, and beside the form only what it needs', async () => {
    const end: AgentElement = { ...LINK, id: 'e5', label: 'To', required: true, answered: true };
    const search: AgentElement = { ...LINK, id: 'e6', label: 'Search jobs', apart: true };
    const page = () => formOf(NAME, end, search, LINK, SUBMIT).page;

    expect((await run(page(), [STOP])).ending).toEqual(ready());
    const every = await run(page(), [STOP], { newWords: false }, undefined, true);
    expect(every.ending).toEqual(asked(LINK));
    // One the page marks as needed may be the application's, in a form of its own.
    const needed = formOf(NAME, { ...search, required: true }, SUBMIT).page;
    expect((await run(needed, [STOP])).ending).toEqual(asked(search));
  });

  it('asks nothing of those though its AI names them, and sends the application with them empty', async () => {
    const end: AgentElement = { ...LINK, id: 'e5', label: 'To', answered: true };
    const search: AgentElement = { ...LINK, id: 'e6', label: 'Search jobs', apart: true };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const remembered: Remembered = { newWords: false };

    // On the form's last step, and on one before it.
    for (const more of [SUBMIT, NEXT]) {
      const { page } = formOf(NAME, end, search, LINK, more);
      const one = await run(page, [asks(end.id, search.id, LINK.id)], { newWords: false });
      expect(one.ending).toEqual(asked(LINK));
    }
    const { page } = formOf(NAME, end, search, SUBMIT);
    const sent = await run(page, [asks(end.id, search.id), PRESS], remembered, policy);
    expect(sent.ending).toEqual({ why: 'sent' });
    expect(remembered.askedOf).toBeUndefined();
    // Asked by a run before, when no one knew: it isn't one they left empty.
    const before: Remembered = { newWords: false, askedOf: [end.label, search.label] };
    expect((await run(page, [PRESS], before, policy)).ending).toEqual({ why: 'sent' });
  });

  it.each([{ theirs: true }, { assessment: true }])(
    'never sends one with what only they can answer left empty beside it: %o',
    async (kind) => {
      const survey: AgentElement = { ...LINK, id: 'e5', label: 'Your age', apart: true, ...kind };
      const { page, did } = formOf(NAME, survey, SUBMIT);
      const remembered: Remembered = { newWords: false };
      const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

      // Its AI names it, and a run after that presses the submit.
      expect((await run(page, [asks(survey.id), STOP], remembered, policy)).ending).toEqual(
        kind.theirs === true ? asked(survey) : ready(survey),
      );
      expect((await run(page, [PRESS], remembered, policy)).ending).toEqual(ready(survey));
      expect(did).toEqual([]);
    },
  );

  it('asks nothing beside the form that its page’s reading would, but what only they can answer', async () => {
    const heard: AgentElement = { ...LINK, id: 'e5', label: 'How did you find us?', apart: true };
    const age: AgentElement = { ...PERMIT, id: 'e6', label: 'Your age', apart: true };
    const { page } = formOf(NAME, heard, age, SUBMIT);
    page.stopsFor = () =>
      Promise.resolve([heard, age].map(({ id, label }) => ({ id, words: label })));
    const remembered: Remembered = { newWords: false };

    expect((await run(page, [], remembered)).ending).toEqual(asked(age));
    expect((await run(page, [STOP], remembered)).ending).toEqual(ready(age));
  });

  it('never sends one they went on with by hand from an assessment left empty', async () => {
    const task: AgentElement = { ...LINK, id: 'e5', label: 'Sort this list', assessment: true };
    const { page, did, answer, again } = inSteps(task);
    const told: AgentPage = {
      ...page,
      read: async () => {
        const shown = await page.read();
        const holds = shown.elements.some(({ id }) => id === task.id);
        return holds
          ? { ...shown, assessments: [{ assessment: 'test', label: task.label }] }
          : shown;
      },
    };
    const remembered: Remembered = { newWords: false };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const go = async (...turns: ScriptStep[]) =>
      (await run(told, turns, remembered, policy)).ending;

    expect(await go()).toMatchObject({ why: 'paused', pause: { why: 'assessment' } });
    await page.click(NEXT.id);
    expect(await go(PRESS)).toEqual(ready());
    expect(did).toEqual([`click ${NEXT.id}`]);

    again();
    answer(task.id, 'Sorted');
    expect(await go(step({ action: 'click', id: NEXT.id }), PRESS)).toEqual({ why: 'sent' });
  });

  it('never sends one they went on with by hand from a page it stopped on without asking', async () => {
    const start: AgentElement = {
      id: 'e6',
      role: 'button',
      label: 'Start the timed test',
      assessment: true,
    };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    /** The run over on a step with these, then the next one on the last step, gone to by hand. */
    const after = async (elements: AgentElement[], turns: ScriptStep[], over: Partial<Reads>) => {
      const one = formOf(NAME, ...elements, NEXT);
      const page: AgentPage = {
        ...one.page,
        read: async () => ({ ...(await one.page.read()), ...over }),
      };
      const remembered: Remembered = { newWords: false };
      const first = await run(page, turns, remembered, policy).catch(() => undefined);
      const last = formOf({ ...NAME, id: 'e11', label: 'City', value: 'Oslo' }, SUBMIT);
      const { ending } = await run(last.page, [PRESS], remembered, policy);
      return { first: first?.ending, then: ending };
    };
    const test = { assessments: [{ assessment: 'timed' as const, label: start.label }] };

    // For an assessment that's a button, with a question on its page it hadn't come to yet.
    for (const elements of [[start], [PERMIT, start]]) {
      const told = await after(elements, [], test);
      expect(told.first).toMatchObject({ pause: { why: 'assessment' } });
      expect(told.then).toEqual(ready());
    }
    // For a bot check, at its AI's own word, and where its AI failed.
    const checked = await after([PERMIT], [], { blocker: 'bot-check' });
    expect(checked).toMatchObject({ first: { pause: { why: 'bot-check' } }, then: ready() });
    expect(await after([PERMIT], [STOP], {})).toEqual({ first: stopped, then: ready() });
    expect(await after([PERMIT], [], {})).toEqual({ first: undefined, then: ready() });
    // On a step it went on to itself, and not only the one it started on.
    const steps = [formOf(NAME, NEXT), formOf(PERMIT, NEXT)];
    let at = 0;
    const onward: AgentPage = {
      ...formOf().page,
      read: async () => ({
        ...((await steps[at]?.page.read()) ?? { address: ADDRESS, elements: [] }),
        ...(at === 0 ? {} : { blocker: 'bot-check' as const }),
      }),
      click: () => {
        at = 1;
        return Promise.resolve({ done: true });
      },
    };
    const remembered: Remembered = { newWords: false };
    const press = step({ action: 'click', id: NEXT.id });
    const { ending } = await run(onward, [press], remembered, policy);
    expect(ending).toMatchObject({ pause: { why: 'bot-check' } });
    const last = await run(formOf(SUBMIT).page, [PRESS], remembered, policy);
    expect(last.ending).toEqual(ready());
    // With nothing of theirs open there, it goes as the mode has it.
    const shut: AgentElement = { ...PERMIT, locked: true };
    expect((await after([shut, LINK], [STOP], {})).then).toEqual({ why: 'sent' });
  });

  it('leaves one to them where it went past a question only they can answer, never asked it', async () => {
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const { page, did, answer, again } = inSteps(PERMIT);
    const remembered: Remembered = { newWords: false };
    const press = step({ action: 'click', id: NEXT.id });
    expect((await run(page, [press, PRESS], remembered, policy)).ending).toEqual(ready());
    expect(did).toEqual([`click ${NEXT.id}`]);

    again();
    answer(PERMIT.id, 'Yes');
    expect((await run(page, [press, PRESS], remembered, policy)).ending).toEqual({ why: 'sent' });
  });

  it('goes by each page as code’s and its resume’s answers leave it, before it goes on', async () => {
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const turns = [step({ action: 'click', id: NEXT.id }), PRESS];
    // Code answers it from what they saved.
    const saved = inSteps(PERMIT);
    let filled = 1;
    const codeFirst = () => {
      saved.answer(PERMIT.id, 'Yes');
      return Promise.resolve(filled--);
    };
    const known = await run({ ...saved.page, codeFirst }, turns, undefined, policy);
    expect(known.ending).toEqual({ why: 'sent' });

    // One of a page's lists turns out to be theirs only once it's opened.
    const list: AgentElement = { ...LINK, id: 'e6', label: 'Which applies to you?' };
    const opened = inSteps(list);
    let found = false;
    const page: AgentPage = {
      ...opened.page,
      read: async () => {
        const shown = await opened.page.read();
        const now = (each: AgentElement) =>
          found && each.id === list.id ? { ...each, theirs: true } : each;
        return { ...shown, elements: shown.elements.map(now) };
      },
      pickFirst: () => {
        const left = found ? 0 : 1;
        found = true;
        return Promise.resolve({ filled: 0, left });
      },
    };
    expect((await run(page, turns, undefined, policy)).ending).toEqual(ready());
  });

  it('keeps what a new job’s first stop found, where another was open in the tab before', async () => {
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const one = formOf(PERMIT, NEXT);
    const checked: AgentPage = {
      ...one.page,
      read: async () => ({ ...(await one.page.read()), blocker: 'bot-check' }),
    };
    const remembered: Remembered = {
      newWords: true,
      job: 'greenhouse|northwind|1',
      askedOf: ['Which days?'],
      leftOf: ['Which days?'],
    };
    expect((await run(checked, [], remembered, policy)).ending).toMatchObject({ why: 'paused' });
    expect(remembered).toMatchObject({ newWords: false, unreadOf: [PERMIT.label] });
    expect(remembered).not.toHaveProperty('leftOf');
    const last = await run(formOf(NAME, SUBMIT).page, [PRESS], remembered, policy);
    expect(last.ending).toEqual(ready());
  });

  it('keeps each step they went on with by hand as unread, though a later one is read', async () => {
    const remembered: Remembered = { newWords: false };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
    const one = formOf(NAME, PERMIT, NEXT);
    const two = formOf(NAME, NOTICE, SUBMIT);

    await run(one.page, [asks(PERMIT.id)], remembered, policy);
    expect((await run(two.page, [PRESS], remembered, policy)).ending).toEqual(asked(NOTICE));
    two.answer(NOTICE.id, 'One month');
    expect((await run(two.page, [PRESS], remembered, policy)).ending).toEqual(ready());
    expect(two.did).toEqual([]);
  });

  describe('past a page that held an answer', () => {
    // A last step in no form, which asks one thing or none: the page can't tell its "Apply" from
    // one that opens an application.
    const APPLY: AgentElement = { id: 'e9', role: 'button', label: 'Apply' };
    const READY = { ...ready(), element: { ...APPLY, submits: true } };
    const PRESS_NEXT = step({ action: 'click', id: NEXT.id });
    /** What runs remember once they've been on the first step, and gone on from it. */
    const pastFirst = async (...first: AgentElement[]) => {
      const remembered: Remembered = { newWords: false };
      const { page } = formOf(...first, NEXT);
      await run(page, [PRESS_NEXT, PRESS_NEXT, PRESS_NEXT], remembered);
      return remembered;
    };

    it.each([
      ['one question', [LINK, APPLY]],
      ['none', [APPLY]],
    ])('takes an “Apply” after %s as the submit, whoever comes to it', async (_, last) => {
      const { page, did } = formOf(...last);
      expect((await run(page, [PRESS], await pastFirst(NAME))).ending).toEqual(READY);
      // The model stopping there is the form's end too.
      expect((await run(page, [STOP], await pastFirst(NAME))).ending).toEqual(READY);
      expect(did).toEqual([]);
    });

    const EMAIL: AgentElement = { ...NAME, id: 'e11', label: 'Email' };
    it.each<[string, AgentElement[]]>([
      ['a field worded as the first step’s', [{ ...NAME, id: 'e10' }]],
      ['a newsletter’s field worded as one there', [{ ...EMAIL, required: false, apart: true }]],
      ['a notice’s “Continue”', [{ ...NEXT, id: 'e10', label: 'Continue', apart: true }]],
      ['a link to the next job', [{ ...NEXT, id: 'e10', role: 'link' }]],
      ['a link that says “Send”', [{ ...SUBMIT, id: 'e10', role: 'link', label: 'Send' }]],
      ['a newsletter’s filled form', [EMAIL, { ...SUBMIT, id: 'e10', label: 'Subscribe' }]],
      ['another form’s submit', [{ ...SUBMIT, id: 'e10', label: 'Send', apart: true }]],
      ['one that keeps it for later', [{ ...SUBMIT, id: 'e10', label: 'Save and finish later' }]],
      ['one that sends feedback', [{ ...SUBMIT, id: 'e10', label: 'Send feedback' }]],
    ])('takes it so beside %s', async (_, others) => {
      const { page, did } = formOf(...others, APPLY);
      expect((await run(page, [PRESS], await pastFirst(NAME, EMAIL))).ending).toEqual(READY);
      expect(did).toEqual([]);
    });

    it('takes it so beside a newsletter’s field worded as the one question before', async () => {
      const { page } = formOf({ ...EMAIL, required: false, apart: true }, APPLY);
      expect((await run(page, [PRESS], await pastFirst(EMAIL))).ending).toEqual(READY);
    });

    it('presses it once where the mode sends, and asks whether it went', async () => {
      const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };
      const { page, did } = formOf(APPLY);
      const { ending } = await run(page, [PRESS], await pastFirst(NAME), policy);
      expect(ending).toEqual({ why: 'sent' });
      expect(did).toEqual(['click e9']);
    });

    it('asks what the form still needs at it first', async () => {
      const { page } = formOf(NOTICE, APPLY);
      const { ending, atSubmit } = await run(page, [PRESS], await pastFirst(NAME));
      expect(ending).toEqual(asked(NOTICE));
      expect(atSubmit?.submit.id).toBe(APPLY.id);
    });

    const TYPED: AgentElement = { ...NAME, came: { from: 'new' } };
    const DONE: AgentElement = { ...LINK, answered: true };
    it.each<[string, AgentElement[], AgentElement[]]>([
      ['the page is the one with that answer', [NAME], [NAME, APPLY]],
      [
        'only a link of that page is gone',
        [NAME, { ...NEXT, id: 'e12', role: 'link' }],
        [NAME, APPLY],
      ],
      ['a question of that page needs no answer any more', [NAME, LINK], [NAME, DONE, APPLY]],
      ['no page before held one', [LINK], [LINK, APPLY]],
      ['a list there held a choice of its own', [{ ...TYPED, required: false }], [APPLY]],
      [
        'what held one is beside the application',
        [LINK, { ...NAME, apart: true, required: false }],
        [APPLY],
      ],
      ['what held one has no words', [{ ...NAME, label: '' }], [APPLY]],
      ['it’s beside the application', [NAME], [{ ...APPLY, apart: true }]],
      ['it’s a link', [NAME], [{ ...APPLY, role: 'link' }]],
      ['it says something else', [NAME], [{ ...APPLY, label: 'Save for later' }]],
    ])('leaves it as it is where %s', async (_, first, last) => {
      const { page, did } = formOf(...last);
      await run(page, [PRESS, STOP], await pastFirst(...first));
      expect(did).toEqual(['click e9']);
    });

    const GO_ON: AgentElement = { ...NEXT, id: 'e10' };
    const SEND: AgentElement = { ...SUBMIT, id: 'e10' };
    it.each<[string, AgentElement, object]>([
      ['the form goes on to a next step', GO_ON, { why: 'stopped' }],
      ['something else there sends it', SEND, { element: { id: SEND.id } }],
      ['all that says is “Send”', { ...SEND, label: 'Send' }, { element: { id: SEND.id } }],
    ])('is not the form’s end where %s, and not pressed all the same', async (_, other, end) => {
      const { page, did } = formOf(other, APPLY);
      const pressed = await run(page, [PRESS], await pastFirst(NAME));
      expect(pressed.ending).toMatchObject({ ...ready(), element: { id: APPLY.id } });
      expect(did).toEqual([]);
      expect((await run(page, [STOP], await pastFirst(NAME))).ending).toMatchObject(end);
    });

    it('stays the form’s own submit beside a “Next”, where the page says it is one', () => {
      const own = { ...APPLY, submits: true };
      const part = theirPart({ newWords: false, begunOf: ['First name'] }, DEFAULT_POLICY);
      expect(submitOf(part.withSubmit([own, GO_ON]))).toEqual(own);
    });

    it('still takes it so once that step’s own question is answered', async () => {
      const { page, did } = formOf(
        { ...LINK, value: 'Sea charts', came: { from: 'saved' } },
        APPLY,
      );
      const remembered = await pastFirst(NAME);
      await run(page, [PRESS], remembered);
      expect((await run(page, [PRESS], remembered)).ending).toEqual(READY);
      expect(did).toEqual([]);
    });

    it('counts what they typed themselves, where the form needs it', async () => {
      const { page } = formOf(APPLY);
      expect((await run(page, [PRESS], await pastFirst(TYPED))).ending).toEqual(READY);
    });

    it('knows it no longer on another job’s page, or in a run started afresh', async () => {
      const { page, did } = formOf(APPLY);
      const remembered = await pastFirst(NAME);
      await run(page, [PRESS, STOP], { ...remembered, job: 'greenhouse|northwind|1' });
      expect(did).toEqual(['click e9']);
      askAfresh(remembered);
      await run(page, [PRESS, STOP], remembered);
      expect(did).toEqual(['click e9', 'click e9']);
    });

    it('is still over there once they’ve dealt with what it stopped on', async () => {
      const part = theirPart(await pastFirst(NAME), DEFAULT_POLICY);
      expect(part.stillOver([{ ...NOTICE, value: 'One month' }, APPLY])).toBe(true);
      expect(part.stillOver([NOTICE, APPLY])).toBe(false);
    });
  });

  it('holds all that was left empty or unread as unread for a run started afresh', () => {
    const remembered: Remembered = {
      newWords: true,
      askedOf: ['Notice period', 'Portfolio link'],
      leftOf: ['Notice period', 'City'],
      unreadOf: ['Portfolio link', 'City'],
    };
    askAfresh(remembered);
    expect(remembered).toEqual({
      newWords: true,
      unreadOf: ['Portfolio link', 'City', 'Notice period'],
    });
  });

  it('forgets what was asked and left empty with the last job’s application', async () => {
    const { page } = formOf(NAME, SUBMIT);
    const words = 'Which days?';
    const remembered: Remembered = {
      newWords: false,
      job: 'greenhouse|northwind|1',
      askedOf: [words],
      leftOf: [words],
      unreadOf: [words],
    };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

    expect((await run(page, [PRESS], remembered, policy)).ending).toEqual({ why: 'sent' });
  });

  it('sends it where the mode does, once they answer every one', async () => {
    const { page, did, answer } = formOf(NAME, NOTICE, SUBMIT);
    const remembered: Remembered = { newWords: false };
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

    await run(page, [PRESS], remembered, policy);
    answer(NOTICE.id, 'One month');
    const carried = await run(page, [PRESS], remembered, policy);

    expect(carried.ending).toEqual({ why: 'sent' });
    expect(did).toEqual(['click e9']);
  });

  it('asks only what’s theirs at a button that may send but isn’t the form’s own submit', async () => {
    const add: AgentElement = { id: 'e7', role: 'button', label: 'Save this job', submits: true };
    const { page } = formOf(NAME, NOTICE, add, SUBMIT);
    const pressed = await run(page, [step({ action: 'click', id: add.id })]);
    expect(pressed.ending).toMatchObject({ why: 'paused', pause: { why: 'ready-to-submit' } });

    const theirs = formOf(NAME, NOTICE, PERMIT, add, SUBMIT);
    const asking = await run(theirs.page, [step({ action: 'click', id: add.id })]);
    expect(asking.ending).toEqual(asked(PERMIT));
  });

  it('asks what the form needs at its own submit, though its words aren’t ones known to send', async () => {
    const send: AgentElement = { ...SUBMIT, label: 'Absenden' };
    const { page } = formOf(NAME, NOTICE, send);

    expect((await run(page, [PRESS])).ending).toEqual(asked(NOTICE));
  });

  it('asks what the form needs at any button that says it sends one, whichever form it’s in', async () => {
    // A longer form beside the application's last step, taken for it.
    const note: AgentElement = { id: 'e7', role: 'button', label: 'Send us a note', submits: true };
    const { page, did } = formOf(NAME, NOTICE, note, { ...SUBMIT, apart: true });
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

    expect((await run(page, [PRESS], undefined, policy)).ending).toEqual(asked(NOTICE));
    expect(did).toEqual([]);
  });

  it('asks what’s theirs alone with what the model asks for, and never again for either', async () => {
    const { page } = formOf(NAME, NOTICE, PERMIT, LINK, SUBMIT);
    const remembered: Remembered = { newWords: false };

    const first = await run(page, [asks(LINK.id)], remembered);
    expect(first.ending).toEqual(asked(PERMIT, LINK));

    // Asked again, it's a wait the model is told of; the rest it named is asked.
    const second = await run(page, [asks(LINK.id), asks(LINK.id, NOTICE.id)], remembered);
    expect(second.log[0]?.waited).toBe(
      "There's nothing to ask the person of e4: go on without asking.",
    );
    expect(second.ending).toEqual(asked(NOTICE));

    // Three in a row and the run can't go on: the form is at its end all the same.
    const third = await run(page, [asks(LINK.id), asks(NOTICE.id), asks(PERMIT.id)], remembered);
    expect(third.ending).toEqual(ready(NOTICE, PERMIT, LINK));
  });

  it('asks what else is theirs at the stop for what the page asks of them, in its order', async () => {
    const visa: AgentElement = { ...PERMIT, id: 'e5', label: 'Will you need a visa?' };
    const { page } = formOf(NAME, NOTICE, PERMIT, visa, LINK, SUBMIT);
    // The page says the visa and the link are theirs, and code read that the permit and visa are.
    page.stopsFor = () =>
      Promise.resolve([visa, LINK].map(({ id, label }) => ({ id, words: label })));
    const remembered: Remembered = { newWords: false };

    const { ending } = await run(page, [], remembered);
    expect(ending).toEqual(asked(PERMIT, visa, LINK));

    // Carried on: none again, as they were told of all three.
    const carried = await run(page, [asks(PERMIT.id), STOP], remembered);
    expect(carried.ending).toEqual(asked(NOTICE));
  });

  it.each([true, false])(
    'knows a question again that the page asks in other words than its element has: required %s',
    async (required) => {
      // The page's reading words it by its label alone, and the element by its section's too.
      const own = 'Why Northwind?';
      const why: AgentElement = { ...LINK, label: `Additional questions: ${own}`, required };
      const { page, did } = formOf(NAME, why, SUBMIT);
      page.stopsFor = () => Promise.resolve([{ id: why.id, words: own }]);
      const remembered: Remembered = { newWords: false };
      const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

      const first = await run(page, [], remembered, policy);
      const carried = await run(page, [PRESS], remembered, policy);

      expect(first.ending).toEqual(asked({ ...why, label: own }));
      // Skipped: not asked again, and never sent without it.
      expect(carried.ending).toEqual(ready(why));
      expect(did).toEqual([]);
    },
  );

  it('tells the model what they left empty, so it doesn’t ask again', async () => {
    const task: AgentElement = { ...LINK, id: 'e5', label: 'Sort this list', assessment: true };
    const { page, answer } = formOf(NAME, NOTICE, LINK, task, NEXT);
    const remembered: Remembered = { newWords: false };
    const first = await run(page, [asks(NOTICE.id, LINK.id, task.id)], remembered);
    expect(first.ending).toEqual(asked(NOTICE, LINK, task));
    answer(LINK.id, 'example.com');
    const carried = await run(page, [STOP], remembered);

    const saw = ({ model }: typeof first) =>
      (model.requests[0]?.messages ?? []).map(({ content }) => content).join('\n');
    expect(saw(first)).not.toContain('left them empty');
    // Not the one they answered, nor the assessment, which its AI may not do either.
    expect(saw(carried)).toContain(
      'The person was asked these and left them empty: e2 "Notice period"\n',
    );
    expect(saw(carried)).toContain('Never ask again for one they left empty');
  });

  it('asks again on a step before the last only for what the form won’t go on without', async () => {
    const { page, answer } = formOf(NAME, NOTICE, LINK, NEXT);
    const remembered: Remembered = { newWords: false };

    const first = await run(page, [asks(NOTICE.id, LINK.id)], remembered);
    const carried = await run(page, [asks(LINK.id), asks(NOTICE.id, LINK.id)], remembered);

    expect(first.ending).toEqual(asked(NOTICE, LINK));
    expect(carried.ending).toEqual(asked(NOTICE));
    // The model stopping there is no end: there's more of the form to come.
    expect((await run(page, [STOP], remembered)).ending).toEqual(stopped);
    // One they answered may need them again, as where the form won't take what they said.
    answer(LINK.id, 'example');
    expect((await run(page, [asks(LINK.id)], remembered)).ending).toEqual(asked(LINK));
  });

  it('is the model’s own stop where the page has no application to submit', async () => {
    const search: AgentElement = { id: 'e5', role: 'text', label: 'Search jobs', required: true };
    const find: AgentElement = { id: 'e6', role: 'button', label: 'Search', submits: true };
    const { page } = formOf(search, find);

    const { ending, events } = await run(page, [STOP]);

    expect(ending).toEqual(stopped);
    expect(events.map(({ is }) => is)).not.toContain('stopped');
  });

  it('asks what’s needed where the submit is held back until then, and isn’t ready while it is', async () => {
    const { page } = formOf(NAME, NOTICE, { ...SUBMIT, locked: true });
    const remembered: Remembered = { newWords: false };

    expect((await run(page, [STOP], remembered)).ending).toEqual(asked(NOTICE));
    expect((await run(page, [STOP], remembered)).ending).toEqual(stopped);
  });

  it('is ready where the run can only go round in circles at the end of the form', async () => {
    const { page } = formOf(NAME, LINK, SUBMIT);
    const nowhere = step({ action: 'click', id: 'e40' });
    const down = step({ action: 'scroll', direction: 'down' });
    const up = step({ action: 'scroll', direction: 'up' });

    expect((await run(page, [nowhere, nowhere, nowhere])).ending).toEqual(ready());
    expect((await run(page, [down, down, down])).ending).toEqual(ready());
    expect(
      (await run(page, [down, up, down, up, step({ action: 'fill', id: 'e4', value: 'x' })]))
        .ending,
    ).toEqual(ready());
    // With no submit there, it's stuck, as it says.
    const middle = formOf(NAME, LINK, NEXT);
    expect((await run(middle.page, [nowhere, nowhere, nowhere])).ending).toMatchObject({
      why: 'stuck',
    });
  });

  it('never sends one with an assessment that came up as it wrote the answers', async () => {
    const start: AgentElement = {
      id: 'e7',
      role: 'button',
      label: 'Start the timed test',
      guarded: true,
      assessment: true,
    };
    const { page, did } = formOf(NAME, start, SUBMIT);
    let drafted = false;
    const policy: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

    const { ending } = await run(
      {
        ...page,
        read: async () => {
          const shown = await page.read();
          return drafted
            ? { ...shown, assessments: [{ assessment: 'timed', label: start.label }] }
            : { ...shown, elements: shown.elements.filter(({ id }) => id !== start.id) };
        },
        draftFirst: () => {
          drafted = true;
          return Promise.resolve(1);
        },
      },
      [PRESS],
      undefined,
      policy,
    );

    expect(ending).toEqual(ready());
    expect(did).toEqual([]);
  });

  it('leaves an assessment they were told of to them, without stopping for it again', async () => {
    const task: AgentElement = {
      ...PERMIT,
      id: 'e5',
      role: 'longText',
      label: 'Sort this list',
      assessment: true,
    };
    const start: AgentElement = {
      id: 'e6',
      role: 'button',
      label: 'Start the test',
      guarded: true,
      assessment: true,
    };
    const { page } = formOf(NAME, task, start, SUBMIT);

    expect((await run(page, [PRESS])).ending).toEqual(ready(task));
    expect((await run(page, [asks(start.id), STOP])).ending).toEqual(ready(task));
    const goesOn = await run(page, [step({ action: 'click', id: start.id }), PRESS]);
    expect(goesOn.ending).toEqual(ready(task));
    // With no submit there, the way on is theirs.
    const only = formOf(NAME, start);
    expect((await run(only.page, [asks(start.id)])).ending).toEqual(asked(start));
    expect((await run(only.page, [step({ action: 'click', id: start.id })])).ending).toEqual(
      asked(start),
    );
  });

  it('remembers a question with no words by where it is', async () => {
    const bare = [
      { ...NOTICE, label: '' },
      { ...NOTICE, id: 'e5', label: '' },
    ];
    const { page } = formOf(NAME, ...bare, SUBMIT);
    const remembered: Remembered = { newWords: false };

    expect((await run(page, [asks('e2')], remembered)).ending).toMatchObject({ why: 'asked' });
    expect(remembered.askedOf).toEqual(['e2']);
    expect((await run(page, [STOP], remembered)).ending).toMatchObject({
      why: 'asked',
      ask: { fields: [{ id: 'e5' }] },
    });
  });
});

describe('a stop at the form’s submit', () => {
  const readyAt = { why: 'ready-to-submit', action: { action: 'click', id: SUBMIT.id } };
  const auto: Policy = { mode: 'auto-submit', sentToday: 0, dailyCap: 10 };

  it('says the submit it’s at, and whether the run had come to its end', async () => {
    const at = { submit: SUBMIT, pause: readyAt, left: [] };
    const form = () => formOf(NAME, NOTICE, PERMIT, LINK, SUBMIT);

    // Its AI stopped, went to press it, or could only go round in circles.
    const nowhere = step({ action: 'click', id: 'e40' });
    for (const turns of [[STOP], [PRESS], [nowhere, nowhere, nowhere]]) {
      expect((await run(form().page, turns)).atSubmit).toEqual({ ...at, reached: true });
    }
    // On its way there: its AI asked, the page's reading did, or another button was pressed.
    expect((await run(form().page, [asks(LINK.id)])).atSubmit).toEqual({ ...at, reached: false });
    const reads = form();
    reads.page.stopsFor = () => Promise.resolve([{ id: LINK.id, words: LINK.label }]);
    expect((await run(reads.page, [])).atSubmit).toEqual({ ...at, reached: false });
    const add: AgentElement = { id: 'e7', role: 'button', label: 'Save this job', submits: true };
    const saves = formOf(NAME, PERMIT, add, SUBMIT);
    const saved = await run(saves.page, [step({ action: 'click', id: add.id })]);
    expect(saved.atSubmit).toEqual({ ...at, reached: false });
  });

  it('says what else holds the submit back, or nothing where the run would send it itself', async () => {
    const stop = async (remembered: Remembered, policy: Policy) =>
      (await run(formOf(NAME, NOTICE, SUBMIT).page, [STOP], remembered, policy)).atSubmit;

    expect(await stop({ newWords: false }, auto)).not.toHaveProperty('pause');
    // What's theirs on the page itself is what it asks now, not a step gone by.
    const theirs = await run(formOf(NAME, PERMIT, SUBMIT).page, [STOP], undefined, auto);
    expect(theirs.ending).toEqual(asked(PERMIT));
    expect(theirs.atSubmit).not.toHaveProperty('pause');
    expect(await stop({ newWords: true }, auto)).toMatchObject({
      pause: { ...readyAt, held: 'new-words' },
    });
    expect(await stop({ newWords: false }, { ...auto, sentToday: 10 })).toMatchObject({
      pause: { why: 'daily-cap' },
    });
    // They went on by hand from a step they were asked on: nothing says they answered there.
    expect(
      await stop({ newWords: false, askedOf: ['Which days?'], unreadOf: ['Which days?'] }, auto),
    ).toMatchObject({ pause: readyAt });
  });

  it('says what earlier stops asked and they left empty, on steps before and here', async () => {
    const remembered: Remembered = {
      newWords: false,
      askedOf: ['Which days?', LINK.label],
      leftOf: ['Which days?', LINK.label],
    };
    const { page } = formOf(NAME, NOTICE, LINK, SUBMIT);

    const { ending, atSubmit } = await run(page, [STOP], remembered);

    expect(ending).toEqual(asked(NOTICE));
    // Never what it asks now: that's theirs to answer yet.
    expect(atSubmit?.left).toEqual([{ words: 'Which days?' }, { id: LINK.id, words: LINK.label }]);
  });

  it('is none where there’s no submit to press yet, or what it asks holds something already', async () => {
    const stops = async (...elements: AgentElement[]) => {
      const { ending, atSubmit } = await run(formOf(...elements).page, [asks(NOTICE.id)]);
      expect(ending).toEqual(asked(NOTICE));
      return atSubmit;
    };

    expect(await stops(NAME, NOTICE, SUBMIT)).toBeDefined();
    expect(await stops(NAME, NOTICE, NEXT)).toBeUndefined();
    expect(await stops(NAME, NOTICE, { ...SUBMIT, locked: true })).toBeUndefined();
    // Its AI asks them to look at what's there, on the page.
    expect(await stops(NAME, { ...NOTICE, value: 'One month' }, SUBMIT)).toBeUndefined();
    expect(await stops(NAME, NOTICE, { ...LINK, value: 'example.com' }, SUBMIT)).toBeDefined();
  });
});

describe('the button that sends a form', () => {
  const link: AgentElement = { id: 'e5', role: 'link', label: 'Send us a note', submits: true };
  const other: AgentElement = { id: 'e6', role: 'button', label: 'Weiter', submits: true };

  it('is the last of its buttons, or of its links where it has no button', () => {
    expect(submitOf([SUBMIT, link])).toBe(SUBMIT);
    expect(submitOf([{ ...SUBMIT, id: 'e7' }, SUBMIT])).toBe(SUBMIT);
    expect(submitOf([NAME, link])).toBe(link);
    expect(submitOf([NAME, NEXT])).toBeUndefined();
  });

  it('is one that says it sends before one after it that doesn’t, and never a form’s beside it', () => {
    const save: AgentElement = { ...other, label: 'Save a draft' };
    const news: AgentElement = { ...other, id: 'e10', label: 'Send me news', apart: true };
    expect(submitOf([NAME, SUBMIT, save])).toBe(SUBMIT);
    expect(submitOf([NAME, SUBMIT, news])).toBe(SUBMIT);
    expect(submitOf([NAME, NEXT, news])).toBeUndefined();
  });

  it('is never one that keeps the form for later, wherever it is', () => {
    const later = { ...SUBMIT, id: 'e10', label: 'Save and finish later' };
    expect(submitOf([NAME, SUBMIT, later])).toBe(SUBMIT);
    expect(submitOf([NAME, NEXT, later])).toBeUndefined();
  });

  it('says it sends one, or stands on a page that holds an answer of theirs', () => {
    expect(submitOf([LINK, SUBMIT])).toBe(SUBMIT);
    expect(submitOf([NAME, other])).toBe(other);
    expect(submitOf([LINK, other])).toBeUndefined();
  });
});
