import { describe, expect, it } from 'vitest';
import { ProviderError, type ProviderErrorKind } from '../../ai/errors';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { scriptedProvider } from '../../ai/scripted-provider';
import type { Ask } from '../../agent/loop';
import type { AgentState, RunEnding } from './agent-run';
import {
  agentFinishOf,
  agentStatus,
  applyCaption,
  applyName,
  askedHereStatus,
  failedSaid,
  handOverOf,
  movedLine,
} from './agent-words';

/* What the side panel says of the agent's run: where it is, how it ended, and what's next. */

const CLICK = { action: 'click' as const, id: 'e12' };
const ended = (ending: RunEnding): AgentState => ({ is: 'ended', ending, lines: [] });
/** A run whose AI, an Anthropic key, failed so; or, `unknown`, that failed on something else. */
const failed = (kind: ProviderErrorKind | 'unknown'): AgentState => ({
  is: 'failed',
  kind,
  said: failedSaid(
    kind === 'unknown' ? new Error('The tab was closed.') : new ProviderError(kind, 'It failed.'),
    { kind: 'anthropic' },
  ),
  lines: [],
});
const NO_AI = 'Please do not use AI tools to write your answers.';
const AT = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const TIMED = { assessment: 'timed', label: 'Start the 30-minute test' } as const;
const RECORDED = { assessment: 'recorded', label: 'Record your answer' } as const;

/** Every way a run can be, each once. */
const EVERY: AgentState[] = [
  { is: 'ready' },
  { is: 'starting' },
  { is: 'working', lines: [] },
  ended({ why: 'stopped', reason: 'Up to the submit button.' }),
  ended({ why: 'sent' }),
  ended({ why: 'asked', ask: { said: 'Which of your two work samples should go in?' } }),
  ended({ why: 'asked', ask: { fields: [{ id: 'e4', words: 'Work sample' }] } }),
  ended({ why: 'stuck', reason: 'Three answers in a row were waits.' }),
  ended({ why: 'budget' }),
  ended({ why: 'cancelled' }),
  ended({ why: 'refused', reason: 'LinkedIn.' }),
  ended({ why: 'paused', pause: { why: 'ready-to-submit', action: CLICK } }),
  ended({ why: 'paused', pause: { why: 'ready-to-submit', action: CLICK, held: 'not-a-board' } }),
  ended({ why: 'paused', pause: { why: 'ready-to-submit', action: CLICK, held: 'new-words' } }),
  ended({ why: 'paused', pause: { why: 'daily-cap', action: CLICK } }),
  ended({ why: 'paused', pause: { why: 'review', action: CLICK } }),
  ended({ why: 'paused', pause: { why: 'bot-check' } }),
  ended({ why: 'paused', pause: { why: 'account' } }),
  ended({ why: 'paused', pause: { why: 'verify-email' } }),
  ended({
    why: 'paused',
    pause: {
      why: 'site-access',
      host: 'careers.northwind.example',
      url: 'https://careers.northwind.example/apply',
    },
  }),
  ended({ why: 'not-allowed', host: 'careers.northwind.example' }),
  ended({ why: 'paused', pause: { why: 'submit-unclear' } }),
  ended({
    why: 'paused',
    pause: { why: 'asks-no-ai', said: NO_AI, company: 'Northwind', address: AT },
  }),
  ended({ why: 'paused', pause: { why: 'asks-no-ai', said: NO_AI, address: AT } }),
  ended({ why: 'paused', pause: { why: 'assessment', found: [TIMED] } }),
  ended({ why: 'paused', pause: { why: 'assessment', found: [TIMED, RECORDED] } }),
  { is: 'no-ai', why: 'none-connected' },
  { is: 'no-ai', why: 'signed-out' },
  { is: 'no-ai', why: 'needs-stronger' },
  { is: 'no-ai', why: 'needs-structured' },
  { is: 'no-ai', why: 'all-spent' },
  failed('rate-limit'),
  failed('quota'),
  failed('auth'),
  failed('network'),
  failed('unknown'),
];

describe('what the panel says of the agent’s run', () => {
  it('offers the panel’s two choices where an employer asks for no AI, quoting it', () => {
    expect(
      handOverOf(
        ended({
          why: 'paused',
          pause: { why: 'asks-no-ai', said: NO_AI, company: 'Northwind', address: AT },
        }),
      ),
    ).toEqual({
      question: 'Use your AI here anyway?',
      go: 'Use my AI anyway',
      back: 'Write my own answers',
      caption: `“${NO_AI}” fillfree remembers this for Northwind.`,
    });
    expect(
      handOverOf(ended({ why: 'paused', pause: { why: 'asks-no-ai', said: NO_AI, address: AT } }))
        ?.caption,
    ).toBe(`“${NO_AI}”`);
  });

  // SPEC 2.7's words: "Allow fillfree on careers.example.com?"
  it('asks to allow a site by its host, and says the run stopped where they said no to it', () => {
    const site = ended({
      why: 'paused',
      pause: {
        why: 'site-access',
        host: 'careers.northwind.example',
        url: 'https://careers.northwind.example/apply',
      },
    });
    expect(handOverOf(site)).toEqual({
      question: 'Allow fillfree on careers.northwind.example?',
      go: 'Allow it',
      back: 'Skip this job',
      caption: 'fillfree asks before it works on a new site.',
    });

    const no = ended({ why: 'not-allowed', host: 'careers.northwind.example' });
    expect(agentStatus(no)).toBe(
      'You didn’t allow fillfree on careers.northwind.example, so it stopped. Nothing was sent.',
    );
    expect(handOverOf(no)).toBeUndefined();
  });

  // DESIGN 6, "The agent's stop for the person's answers": asked on the panel's own cards.
  it('counts the questions it stopped on where the panel asks them on its cards, then what’s left for the page', () => {
    const one = ended({ why: 'asked', ask: { fields: [{ id: 'e4', words: 'Work sample' }] } });
    const two = ended({
      why: 'asked',
      ask: {
        fields: [
          { id: 'e4', words: 'Work sample' },
          { id: 'e7', words: 'How do you say your name?' },
        ],
      },
    });
    expect(askedHereStatus(one)).toBe('It needs you for a question.');
    expect(askedHereStatus(two)).toBe('It needs you for 2 questions.');
    // Once no card asks: what's still for the page, or that the answers went in.
    expect(askedHereStatus(two, [{ id: 'e7', words: 'How do you say your name?' }])).toBe(
      'It needs you for a question on the page.',
    );
    expect(askedHereStatus(two, [])).toBe('Your answers are in.');
    expect(askedHereStatus(ended({ why: 'asked', ask: { said: 'Which sample?' } }))).toBe(
      undefined,
    );
    expect(askedHereStatus(ended({ why: 'paused', pause: { why: 'bot-check' } }))).toBe(undefined);
  });

  it('after the cards, names only what’s still for the page, and with none, asks to go on', () => {
    const two = ended({
      why: 'asked',
      ask: {
        fields: [
          { id: 'e4', words: 'Work sample' },
          { id: 'e7', words: 'How do you say your name?' },
        ],
      },
    });
    expect(handOverOf(two, [])).toEqual({
      question: 'Go on with the application?',
      go: 'Carry on',
      caption: 'fillfree goes on from where the page is now.',
    });
    expect(handOverOf(two, [{ id: 'e7', words: 'How do you say your name?' }])).toEqual({
      question: 'Answered it on the page?',
      go: 'Carry on',
      caption: 'fillfree goes on from where the page is now.',
      ask: { fields: [{ id: 'e7', words: 'How do you say your name?' }] },
    });
    // Where its AI named no field, there were no cards: the card is as it was.
    const said = ended({ why: 'asked', ask: { said: 'Which sample?' } });
    expect(handOverOf(said, [])).toEqual(handOverOf(said));
  });

  it('says the employer asks for no AI, by its name where it’s known, and that their AI was asked nothing', () => {
    expect(
      agentStatus(
        ended({
          why: 'paused',
          pause: { why: 'asks-no-ai', said: NO_AI, company: 'Northwind', address: AT },
        }),
      ),
    ).toBe('Northwind asks you not to use AI, so fillfree stopped before asking yours.');
    expect(
      agentStatus(ended({ why: 'paused', pause: { why: 'asks-no-ai', said: NO_AI, address: AT } })),
    ).toBe('This employer asks you not to use AI, so fillfree stopped before asking yours.');
  });

  it('stops for the assessments on a page, naming each, and asks whether they’re done (DESIGN 6)', () => {
    const one = ended({ why: 'paused', pause: { why: 'assessment', found: [TIMED] } });
    const two = ended({ why: 'paused', pause: { why: 'assessment', found: [TIMED, RECORDED] } });

    expect(agentStatus(one)).toBe('This page has a timed test. Do it, then carry on.');
    expect(handOverOf(one)).toEqual({
      question: 'Done it on the page?',
      go: 'Carry on',
      caption: 'fillfree goes on with the rest, and never does it for you.',
    });
    expect(agentStatus(two)).toBe(
      'This page has a timed test and an answer to record. Do them, then carry on.',
    );
    expect(handOverOf(two)).toEqual({
      question: 'Done them on the page?',
      go: 'Carry on',
      caption: 'fillfree goes on with the rest, and never does these for you.',
    });
  });

  it('says each state in fillfree’s voice: whole sentences, plain, with no harness words', () => {
    for (const state of EVERY) {
      const words = agentStatus(state);
      expect(words, JSON.stringify(state)).toMatch(/^[A-Zf].*[.”]$/);
      // DESIGN 3: no em dashes, no exclamation marks, and nothing of the harness's.
      expect(words).not.toMatch(/[—!]|\be\d+\b|Three answers|waits?\b/);
    }
  });

  it('asks for another AI in the words of the button it’s for', () => {
    for (const why of [
      'needs-stronger',
      'needs-structured',
      'needs-search',
      'too-large',
    ] as const) {
      expect(agentStatus({ is: 'no-ai', why })).toMatch(
        /and fillfree can fill and answer with it\.$/,
      );
    }
  });

  it('says how its AI failed as fillfree says it everywhere, by name and with its code', () => {
    const anthropic = { kind: 'anthropic' } as const;
    expect(failedSaid(new ProviderError('rate-limit', 'Slow down.'), anthropic)).toEqual({
      words:
        'Anthropic asked fillfree to slow down. It only takes so many requests at a time. Try again in a minute.',
      code: 'E204',
    });
    expect(failedSaid(new ProviderError('network', 'Offline.'), anthropic)).toEqual({
      words: 'fillfree couldn’t reach Anthropic. Check your internet connection, then try again.',
      code: 'E210',
    });
    // Anything else that ended it is the run's own, and so is an AI failing before it was known.
    const own = {
      words: 'fillfree couldn’t carry on here, so it stopped. Try again.',
      code: 'E308',
    };
    expect(failedSaid(new Error('The tab was closed.'), anthropic)).toEqual(own);
    expect(failedSaid(new ProviderError('network', 'Offline.'), undefined)).toEqual(own);
    // Cut off by their stop: what a stop says, with no code.
    expect(failedSaid(new ProviderError('cancelled', 'Aborted.'), anthropic)).toEqual({
      words: 'Stopped. Nothing more will be done.',
    });
  });

  it('says each way a run can end differently, so the person knows which', () => {
    const endings = EVERY.filter(({ is }) => is === 'ended').map(agentStatus);

    expect(new Set(endings).size).toBe(endings.length);
  });

  it('says what’s the person’s next where a run hands over, naming the site', () => {
    expect(agentStatus(ended({ why: 'paused', pause: { why: 'bot-check' } }))).toBe(
      'There’s a check on the page only you can do. Do it, then carry on.',
    );
    expect(
      agentStatus(
        ended({
          why: 'paused',
          pause: {
            why: 'site-access',
            host: 'careers.northwind.example',
            url: 'https://careers.northwind.example/apply',
          },
        }),
      ),
    ).toBe('fillfree can’t work on careers.northwind.example yet. That’s your call.');
    expect(agentStatus(ended({ why: 'paused', pause: { why: 'submit-unclear' } }))).toBe(
      'fillfree pressed submit but can’t tell if it went. Check the page before you do anything else.',
    );
  });

  it('says why “Submit for me” left a submit to the person, where it did', () => {
    const ready = (held?: 'not-a-board' | 'new-words') =>
      agentStatus(
        ended({
          why: 'paused',
          pause: { why: 'ready-to-submit', action: CLICK, ...(held ? { held } : {}) },
        }),
      );

    expect(ready()).toBe('Ready to submit. Check it, then submit it yourself.');
    expect(ready('not-a-board')).toBe(
      'Ready to submit. fillfree only submits for you on job boards it knows, so check it, then submit it yourself.',
    );
    expect(ready('new-words')).toBe(
      'Ready to submit. An answer here isn’t from your profile or saved answers, so check it, then submit it yourself.',
    );
    expect(agentStatus(ended({ why: 'paused', pause: { why: 'daily-cap', action: CLICK } }))).toBe(
      'Ready to submit. That’s today’s limit of applications fillfree sends for you, so check this one, then submit it yourself.',
    );
  });

  it('says what they were asked and left empty at the submit, as a line and on the finish (DESIGN 6)', () => {
    const ready = (...words: string[]) =>
      ended({
        why: 'paused',
        pause: {
          why: 'ready-to-submit',
          action: CLICK,
          left: words.map((each, at) => ({ id: `e${String(at)}`, words: each })),
        },
      });

    expect(agentStatus(ready('Notice period'))).toBe(
      'Ready to submit. You left “Notice period” empty. Check the form, then submit it yourself.',
    );
    expect(agentFinishOf(ready('Notice period', 'Start date'))?.next).toBe(
      'You left 2 questions empty. Check the form, then submit it yourself.',
    );
    expect(agentFinishOf(ready(''))?.next).toBe(
      'You left a question empty. Check the form, then submit it yourself.',
    );
  });

  it('is a finish at the submit and once sent, what’s done over what’s theirs, as the card shows it too, and nowhere else', () => {
    expect(
      agentFinishOf(ended({ why: 'paused', pause: { why: 'ready-to-submit', action: CLICK } })),
    ).toEqual({
      done: 'Ready to submit.',
      next: 'Check it, then submit it yourself.',
      shown: { words: 'ready to ', marked: 'submit.' },
    });
    expect(
      agentFinishOf(ended({ why: 'paused', pause: { why: 'daily-cap', action: CLICK } })),
    ).toEqual({
      done: 'Ready to submit.',
      next: 'That’s today’s limit of applications fillfree sends for you, so check this one, then submit it yourself.',
      shown: { words: 'ready to ', marked: 'submit.' },
    });
    expect(agentFinishOf(ended({ why: 'sent' }))).toEqual({
      done: 'Sent.',
      next: 'The page said it went through.',
      shown: { words: '', marked: 'sent.' },
    });
    // The model's own stop says nothing is done; every other way a run is gets no finish.
    const finishes = EVERY.filter((state) => agentFinishOf(state) !== undefined);
    expect(finishes.map((state) => agentFinishOf(state)?.done)).toEqual([
      'Sent.',
      'Ready to submit.',
      'Ready to submit.',
      'Ready to submit.',
      'Ready to submit.',
    ]);
    // The status says the same: what's done, then what's theirs.
    for (const state of finishes) {
      const finish = agentFinishOf(state);
      expect(agentStatus(state)).toBe(`${finish?.done ?? ''} ${finish?.next ?? ''}`);
    }
  });

  it('never says the form is done where the model stopped: it quotes why, and the page is theirs to check', () => {
    expect(agentStatus(ended({ why: 'stopped', reason: 'This job is closed.' }))).toBe(
      'It stopped, saying “This job is closed.” Check the page before you submit it yourself.',
    );
    expect(agentStatus(ended({ why: 'stopped', reason: 'Up to the submit button.' }))).not.toMatch(
      /^Done/,
    );
  });

  it('counts the questions it stopped for, which the card names, and never puts its AI’s words as the form’s', () => {
    const company = { id: 'e4', words: 'Current (or most recent) company' };
    const privacy = { id: 'e9', words: 'Privacy notice' };
    const status = (ask: Ask) => agentStatus(ended({ why: 'asked', ask }));

    expect(status({ fields: [company] })).toBe('It needs you for a question on the page.');
    expect(status({ fields: [company, privacy] })).toBe(
      'It needs you for 2 questions on the page.',
    );
    expect(status({ said: 'Which of your two work samples should go in?' })).toBe(
      'Your AI stopped to ask you something.',
    );
  });

  it('asks on its card whether they answered the fields on the page, or did what its AI asks', () => {
    const company = { id: 'e4', words: 'Current (or most recent) company' };
    const privacy = { id: 'e9', words: 'Privacy notice' };
    const card = (ask: Ask) => handOverOf(ended({ why: 'asked', ask }));
    const goesOn = { go: 'Carry on', caption: 'fillfree goes on from where the page is now.' };

    expect(card({ fields: [company] })).toEqual({
      question: 'Answered it on the page?',
      ...goesOn,
      ask: { fields: [company] },
    });
    expect(card({ fields: [company, privacy] })).toMatchObject({
      question: 'Answered them on the page?',
    });
    expect(card({ said: 'Which sample?' })).toMatchObject({ question: 'Done what it asks?' });
  });
});

describe('what the log says as the work moves to another AI', () => {
  it('names the one in use and the one used up as the person knows them, with when it comes back', () => {
    const free = scriptedProvider([], { id: FREE_CONNECTION_ID, ref: { kind: 'openrouter' } });
    const google = scriptedProvider([], { id: 'google', ref: { kind: 'gemini' } });
    const home = scriptedProvider([], {
      id: 'home',
      ref: { kind: 'gemini', label: 'Home Gemini' },
    });

    expect(movedLine(google, free, '01:00')).toEqual({
      icon: 'done',
      text: 'Using your Gemini key',
      detail: 'The free AI with OpenRouter is used up until 01:00',
    });
    expect(movedLine(free, home, '09:00')).toEqual({
      icon: 'done',
      text: 'Using the free AI with OpenRouter',
      detail: 'Home Gemini is used up until 09:00',
    });
  });
});

describe('what the agent’s button says it will do', () => {
  const STOPS =
    'It fills what it knows, answers the rest with your AI, and stops before submitting.';
  const elsewhere = 'https://careers.example/harbour-ferries/apply';

  it('says it stops before submitting, by default and anywhere “Submit for me” can’t send', () => {
    expect(applyCaption('review-before-submit', AT)).toBe(STOPS);
    expect(applyCaption('auto-submit', elsewhere)).toBe(STOPS);
    expect(applyCaption('auto-submit', 'https://ferries.recruitee.com/o/pilot/c/new')).toBe(STOPS);
    expect(applyCaption('auto-submit', undefined)).toBe(STOPS);
  });

  it('says it submits, and when it won’t, in “Submit for me” on a board fillfree knows', () => {
    expect(applyCaption('auto-submit', AT)).toBe(
      'It fills what it knows, answers the rest with your AI, and submits for you. If an answer isn’t from your profile or saved answers, it stops for you to check it first.',
    );
  });

  it('says it asks before each step in “Review every step”', () => {
    expect(applyCaption('review-every-step', AT)).toBe(
      'It fills what it knows, asks your OK before each step your AI takes, and stops before submitting.',
    );
  });
});

describe('the agent’s button’s name', () => {
  const elsewhere = 'https://careers.example/harbour-ferries/apply';

  it('applies only where a run sends: “Submit for me” on a board fillfree knows', () => {
    expect(applyName('auto-submit', AT)).toBe('Apply with my AI');
  });

  it('fills and answers anywhere else, as a run stops before the submit there', () => {
    expect(applyName('review-before-submit', AT)).toBe('Fill and answer with my AI');
    expect(applyName('review-every-step', AT)).toBe('Fill and answer with my AI');
    expect(applyName('auto-submit', elsewhere)).toBe('Fill and answer with my AI');
    expect(applyName('auto-submit', undefined)).toBe('Fill and answer with my AI');
  });
});
