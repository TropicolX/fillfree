import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Connection } from '../../ai/connection';
import { ProviderError } from '../../ai/errors';
import type { Moved } from '../../ai/moving';
import type { UsageLog } from '../../ai/usage-log';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { scriptedProvider } from '../../ai/scripted-provider';
import type { Driving, Where } from '../../agent/driver';
import type { AgentPage } from '../../agent/loop';
import { AGENT_TASK, agentServices, type AgentDeps } from './agent-services';
import { Profile } from '../../profiles/profile';
import type { RecordInput } from '../../tracker/record';
import type { AgentRing } from './rings';

/* The agent's run, as the side panel gives it what it needs, with stand-ins for the browser. */

const TAB = 7;
const NOBODY = { profile: undefined, saved: [], workIn: null };

/** A connection, by its id, as strong and structured as it's said to be. */
const connection = (id: string, strong: boolean, structured = true): Connection => ({
  id,
  kind: 'openrouter',
  model: `${id}-model`,
  capabilities: { strong, structured, streaming: true, contextTokens: 128_000 },
});

/** The services for these connections, building each into a provider unless it's broken. */
function servicesFor(list: Connection[], broken: string[] = [], chosen?: string, spent = {}) {
  const rings: (AgentRing | undefined)[] = [];
  const deps: AgentDeps = {
    tabId: TAB,
    connections: {
      list: () => Promise.resolve(list),
      connected: () => Promise.resolve(list),
      default: () => Promise.resolve(list.find(({ id }) => id === chosen)),
      spent: () => Promise.resolve(spent),
      spend: () => Promise.resolve(),
      keepLimit: () => Promise.resolve(),
    },
    build: (each) =>
      broken.includes(each.id)
        ? Promise.reject(new Error('Its key has gone.'))
        : Promise.resolve(scriptedProvider([], { id: each.id, capabilities: each.capabilities })),
    answers: () => Promise.resolve(NOBODY),
    mayUse: () => Promise.resolve(true),
    ring: (acting) => rings.push(acting),
  };
  return { deps, rings };
}

describe('the AI the agent runs on', () => {
  it('is a strong model that answers in a fixed shape, the person’s default first, past one that’s broken', async () => {
    const { deps } = servicesFor(
      [connection('small', false), connection('broken', true), connection('strong', true)],
      ['broken'],
    );

    const routed = await agentServices(deps).route();

    expect(routed.ok && routed.provider.id).toBe('strong');
    const { deps: chosen } = servicesFor(
      [connection('first', true), connection('mine', true)],
      [],
      'mine',
    );
    const mine = await agentServices(chosen).route();
    expect(mine.ok && mine.provider.id).toBe('mine');
  });

  it('is none, with why, where nothing connected can drive a page', async () => {
    expect(await agentServices(servicesFor([]).deps).route()).toEqual({
      ok: false,
      reason: 'none-connected',
    });
    expect(await agentServices(servicesFor([connection('small', false)]).deps).route()).toEqual({
      ok: false,
      reason: 'needs-stronger',
    });
  });

  it('is none where the one it would use is out for the day and the rest are paid keys, with when it comes back', async () => {
    const midnight = Date.UTC(2099, 0, 1);
    const { deps } = servicesFor(
      [connection('first', true), connection('mine', true)],
      [],
      'mine',
      { mine: midnight },
    );

    expect(await agentServices(deps).route()).toEqual({
      ok: false,
      reason: 'all-spent',
      until: midnight,
    });
  });
});

describe('the AI the agent runs on, as a free allowance is used up', () => {
  it('moves to the next free one, keeping the used-up one for every page, and tells of the move', async () => {
    const back = Date.UTC(2099, 0, 1);
    const used = new ProviderError('quota', 'Used up for today.', { resetsAt: back });
    const free = { ...connection(FREE_CONNECTION_ID, true), kind: 'openrouter' as const };
    const google = { ...connection('google', true), kind: 'gemini' as const };
    const spends: [string, number][] = [];
    const { deps } = servicesFor([free, google], [], FREE_CONNECTION_ID);
    deps.connections = {
      ...deps.connections,
      spend: (id, until) => {
        spends.push([id, until]);
        return Promise.resolve();
      },
    };
    deps.build = (each) =>
      Promise.resolve(
        scriptedProvider(each.id === 'google' ? [{ value: 'on' }] : [{ error: used }], {
          id: each.id,
          ref: { kind: each.kind },
        }),
      );
    const moved = vi.fn<Moved>();

    const routed = await agentServices(deps).route(moved);
    if (!routed.ok) throw new Error(routed.reason);
    const answer = await routed.provider.structured({
      messages: [],
      name: 'turn',
      schema: z.string(),
    });

    expect(answer.value).toBe('on');
    expect(routed.provider.id).toBe('google');
    expect(spends).toEqual([[FREE_CONNECTION_ID, back]]);
    expect(moved.mock.calls.map(([to, from, until]) => [to.id, from.id, until])).toEqual([
      ['google', FREE_CONNECTION_ID, back],
    ]);
  });
});

describe('the ring the agent asks for', () => {
  it('is in the frame the form was last found in, which the panel is told, and nothing before a form is found', async () => {
    const { deps, rings } = servicesFor([]);
    let frame = 'board-form';
    const where = (): Where => ({
      frame,
      transport: () => Promise.resolve(undefined),
      form: {
        read: () => Promise.resolve([]),
        fill: () => Promise.resolve({ done: false, why: 'gone' }),
      },
    });
    // The page as a test drives it: each read finds the form, as the driver's does, and the
    // page says nothing. Only `read` is used here.
    const drive = ({ locate }: Driving) => {
      const read: AgentPage['read'] = async () => {
        await locate();
        return { address: '', elements: [] };
      };
      return { read } as unknown as AgentPage;
    };
    const services = agentServices({ ...deps, drive, locate: () => Promise.resolve(where()) });

    services.acting?.({ id: 'e2', doing: 'filling' });
    expect(services.frame?.()).toBeUndefined();
    const page = services.page(NOBODY);
    await page.read();
    services.acting?.({ id: 'e2', doing: 'filling' });
    frame = 'after-a-submit';
    await page.read();
    services.acting?.({ id: 'e1', doing: 'pressing' });
    services.acting?.(undefined);
    // Once the run is over, for the rings of the fields it stopped for.
    expect(services.frame?.()).toBe('after-a-submit');

    expect(rings).toEqual([
      undefined,
      { tabId: TAB, frame: 'board-form', id: 'e2', doing: 'filling' },
      { tabId: TAB, frame: 'after-a-submit', id: 'e1', doing: 'pressing' },
      undefined,
    ]);
  });
});

describe('showing the person a field it stopped for (DESIGN 6)', () => {
  it('brings the tab forward and asks the frame the form was found in to show it', async () => {
    const { deps } = servicesFor([]);
    const did: string[] = [];
    const sent: unknown[] = [];
    let answer: unknown = { ok: true, value: { shown: true } };
    const where: Where = {
      frame: 'board-form',
      transport: (envelope) => {
        sent.push(envelope);
        return Promise.resolve(answer);
      },
      form: {
        read: () => Promise.resolve([]),
        fill: () => Promise.resolve({ done: false, why: 'gone' }),
      },
    };
    const drive = ({ locate }: Driving) =>
      ({
        read: async () => {
          await locate();
          return { address: '', elements: [] };
        },
      }) as unknown as AgentPage;
    const services = agentServices({
      ...deps,
      drive,
      locate: () => Promise.resolve(where),
      front: () => {
        did.push('front');
        return Promise.resolve();
      },
    });

    // Before a form is found, there's nowhere to show it.
    expect(await services.show?.('e3')).toBe(false);
    await services.page(NOBODY).read();
    expect(await services.show?.('e3')).toBe(true);
    // The page has moved on: the field isn't there, or nothing answers in that frame.
    answer = { ok: true, value: { shown: false } };
    expect(await services.show?.('e3')).toBe(false);
    answer = undefined;
    expect(await services.show?.('e3')).toBe(false);

    expect(did).toEqual(['front', 'front', 'front']);
    expect(sent[0]).toMatchObject({ type: 'showField', payload: { id: 'e3' }, to: 'board-form' });
  });
});

describe('the usage log the run keeps', () => {
  const POSTING = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
  const ask = { messages: [], name: 'next_step', schema: z.string() };

  /** The services on one AI, logging to `entries`, reading `readings` in turn. */
  function logging(readings: string[], startsAt?: string) {
    const { deps } = servicesFor([]);
    const entries: Parameters<UsageLog['record']>[0][] = [];
    let next = 0;
    const services = agentServices({
      ...deps,
      title: 'Fleet Planner at Northwind',
      connections: {
        ...deps.connections,
        list: () => Promise.resolve([connection('google', true)]),
        connected: () => Promise.resolve([connection('google', true)]),
      },
      build: (each) =>
        Promise.resolve(
          scriptedProvider(readings.map(() => ({ value: 'next' })).concat({ value: 'next' }), {
            id: each.id,
            ref: { kind: 'gemini' },
          }),
        ),
      drive: () =>
        ({
          read: () => Promise.resolve({ address: readings[next++] ?? '', elements: [] }),
        }) as unknown as AgentPage,
      log: {
        record: (entry) => {
          entries.push(entry);
          return Promise.resolve();
        },
      },
      ...(startsAt === undefined ? {} : { startsAt }),
    });
    return { services, entries };
  }

  it('has each of the agent’s requests under one application for the whole run: the page it started on', async () => {
    const { services, entries } = logging([
      `${POSTING}?gh_src=feed#app`,
      `${POSTING}/apply`,
      `${POSTING}/confirmation`,
    ]);
    const routed = await services.route();
    if (!routed.ok) throw new Error(routed.reason);
    const page = services.page(NOBODY);

    // Before the page is read, a request is for no application yet.
    await routed.provider.structured(ask);
    for (let step = 0; step < 3; step++) {
      await page.read();
      await routed.provider.structured(ask);
    }

    const application = { address: POSTING, title: 'Fleet Planner at Northwind' };
    expect(entries.map(({ task, connectionId }) => [task, connectionId])).toEqual(
      Array.from({ length: 4 }, () => [AGENT_TASK, 'google']),
    );
    expect(entries.map((entry) => entry.application)).toEqual([
      undefined,
      application,
      application,
      application,
    ]);
  });

  it('has a queued application’s requests under its own page, from the first, so a run carried on later counts with it', async () => {
    const { services, entries } = logging([`${POSTING}/apply`], POSTING);
    const routed = await services.route();
    if (!routed.ok) throw new Error(routed.reason);

    await routed.provider.structured(ask);
    await services.page(NOBODY).read();
    await routed.provider.structured(ask);

    expect(entries.map((entry) => entry.application?.address)).toEqual([POSTING, POSTING]);
  });
});

describe('the tracker’s record the run keeps', () => {
  it('is of the form as the run last read it, not a page before or after it or one it stopped at, where the panel keeps one', async () => {
    const { deps } = servicesFor([]);
    const kept: RecordInput[] = [];
    const POSTING = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
    const readings = [
      { address: POSTING, elements: [{ id: 'e1', role: 'link', label: 'Apply' }] },
      {
        address: `${POSTING}#app`,
        elements: [{ id: 'e1', role: 'text', label: 'First name', value: 'Alex' }],
      },
      {
        address: `${POSTING}#app`,
        elements: [
          { id: 'e1', role: 'text', label: 'First name', value: 'Alex' },
          { id: 'e2', role: 'file', label: 'Resume/CV', value: 'alex-rivera.pdf' },
          { id: 'e3', role: 'button', label: 'Submit application', submits: true },
        ],
      },
      // A sign-in in the way, then LinkedIn: the run stops at each before working on it.
      {
        address: `${POSTING}#app`,
        elements: [{ id: 'e1', role: 'email', label: 'Email', value: 'alex@example.com' }],
        blocker: 'account',
      },
      {
        address: 'https://www.linkedin.com/jobs/view/4417702/apply/',
        elements: [{ id: 'e1', role: 'text', label: 'Phone', value: '555-0142' }],
      },
      { address: `${POSTING}/confirmation`, elements: [{ id: 'e1', role: 'link', label: 'Jobs' }] },
    ];
    let next = 0;
    const drive = () => ({ read: () => Promise.resolve(readings[next++]) }) as unknown as AgentPage;
    const services = agentServices({
      ...deps,
      drive,
      title: 'Fleet Planner at Northwind',
      keepRecord: (input) => {
        kept.push(input);
        return Promise.resolve();
      },
    });

    // Over before any form was read: nothing to keep.
    const page = services.page(NOBODY);
    await page.read();
    await services.finished?.({ why: 'cancelled' });
    expect(kept).toEqual([]);
    for (let read = 1; read < readings.length; read += 1) await page.read();
    await services.finished?.({ why: 'sent' });

    expect(kept).toEqual([
      expect.objectContaining({
        address: `${POSTING}#app`,
        title: 'Fleet Planner',
        by: 'agent',
        documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
        answers: [{ question: 'First name', answer: 'Alex' }],
        stage: 'applied',
      }),
    ]);
    // Where the panel keeps no record, the run isn't told to keep one.
    expect(agentServices(deps).finished).toBeUndefined();
  });

  it('names the job it was for, where the queue took it from the feed', async () => {
    const { deps } = servicesFor([]);
    const kept: RecordInput[] = [];
    const reading = {
      address: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
      elements: [{ id: 'e1', role: 'text', label: 'First name', value: 'Alex' }],
    };
    const drive = () => ({ read: () => Promise.resolve(reading) }) as unknown as AgentPage;
    const services = agentServices({
      ...deps,
      drive,
      title: 'Fleet Planner',
      jobId: 'job-17',
      keepRecord: (input) => {
        kept.push(input);
        return Promise.resolve();
      },
    });

    await services.page(NOBODY).read();
    await services.finished?.({ why: 'sent' });

    expect(kept).toEqual([expect.objectContaining({ title: 'Fleet Planner', jobId: 'job-17' })]);
  });
  it('names the company it was for, read at the page the application started on, where it’s known', async () => {
    const { deps } = servicesFor([]);
    const POSTING = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
    const readings = [
      { address: POSTING, elements: [{ id: 'e1', role: 'link', label: 'Apply' }] },
      {
        address: 'https://forms.northwind.example/apply/2',
        elements: [{ id: 'e1', role: 'text', label: 'First name', value: 'Alex' }],
      },
    ];
    const keptWith = async (companyAt: AgentDeps['companyAt'], startsAt?: string) => {
      const kept: RecordInput[] = [];
      const asked: string[] = [];
      let next = 0;
      const services = agentServices({
        ...deps,
        drive: () => ({ read: () => Promise.resolve(readings[next++]) }) as unknown as AgentPage,
        keepRecord: (input) => {
          kept.push(input);
          return Promise.resolve();
        },
        ...(companyAt === undefined
          ? {}
          : {
              companyAt: (address: string) => {
                asked.push(address);
                return companyAt(address);
              },
            }),
        ...(startsAt === undefined ? {} : { startsAt }),
      });
      const page = services.page(NOBODY);
      await page.read();
      await page.read();
      await services.finished?.({ why: 'sent' });
      return { record: kept[0], asked };
    };

    const named = await keptWith(() => Promise.resolve({ name: '  Northwind Freight ' }));
    expect(named.record).toMatchObject({ company: 'Northwind Freight' });
    expect(named.asked).toEqual([POSTING]);
    const queued = await keptWith(
      () => Promise.resolve({ name: 'Northwind Freight' }),
      `${POSTING}?queued`,
    );
    expect(queued.asked).toEqual([`${POSTING}?queued`]);
    for (const unknown of [
      () => Promise.resolve(undefined),
      () => Promise.resolve({}),
      () => Promise.resolve({ name: ' ' }),
      () => Promise.reject(new Error('The board is down.')),
      undefined,
    ]) {
      const { record } = await keptWith(unknown);
      expect(record).toMatchObject({ answers: [{ question: 'First name', answer: 'Alex' }] });
      expect(record).not.toHaveProperty('company');
    }
  });

  it('names the profile it went under, by its name then, where the run filled from one', async () => {
    const { deps } = servicesFor([]);
    const DECK = Profile.parse({
      id: 'profile-deck',
      createdAt: 1,
      updatedAt: 1,
      name: 'Deck officer',
      headline: 'Watchkeeping on the night crossings',
    });
    const keptWith = async (given: typeof NOBODY | { profile: Profile }) => {
      const kept: RecordInput[] = [];
      const services = agentServices({
        ...deps,
        drive: () =>
          ({
            read: () =>
              Promise.resolve({
                address: 'https://forms.northwind.example/apply/2',
                elements: [{ id: 'e1', role: 'text', label: 'First name', value: 'Alex' }],
              }),
          }) as unknown as AgentPage,
        keepRecord: (input) => {
          kept.push(input);
          return Promise.resolve();
        },
      });
      await services.page({ ...NOBODY, ...given }).read();
      await services.finished?.({ why: 'sent' });
      return kept[0];
    };

    expect((await keptWith({ profile: DECK }))?.profile).toEqual({
      id: 'profile-deck',
      name: 'Deck officer',
    });
    const none = await keptWith(NOBODY);
    expect(none).toMatchObject({ answers: [{ question: 'First name', answer: 'Alex' }] });
    expect(none).not.toHaveProperty('profile');
  });
});

describe('the policy the run goes by', () => {
  it('is the person’s where the panel gives it, and the default where it doesn’t', async () => {
    const { deps } = servicesFor([]);
    const policy = () =>
      Promise.resolve({ mode: 'auto-submit' as const, dailyCap: 3, sentToday: 1 });

    expect(await agentServices({ ...deps, policy }).policy?.()).toEqual({
      mode: 'auto-submit',
      dailyCap: 3,
      sentToday: 1,
    });
    expect(agentServices(deps).policy).toBeUndefined();
  });
});

describe('what the run asks the person’s AI before the model’s turn', () => {
  const HERE = 'https://job-boards.greenhouse.io/northwind/jobs/2';
  const SAILOR = {
    ...NOBODY,
    profile: Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Deck work',
      experience: [
        { id: 'x1', title: 'Deck Officer', company: 'Harbour Ferries', start: '2019', end: '2024' },
      ],
    }),
  };

  it('picks and names the jobs like the role on their AI, from the profile the run fills from, each logged under the application', async () => {
    const { deps } = servicesFor([]);
    const provider = scriptedProvider(
      [{ value: { picks: [{ question: 1, choices: ['Old Town'] }] } }, { value: { jobs: [1] } }],
      { id: 'google' },
    );
    const entries: Parameters<UsageLog['record']>[0][] = [];
    const given: Driving[] = [];
    const services = agentServices({
      ...deps,
      title: 'Fleet Planner',
      connections: {
        ...deps.connections,
        list: () => Promise.resolve([connection('google', true)]),
        connected: () => Promise.resolve([connection('google', true)]),
      },
      build: () => Promise.resolve(provider),
      companyAt: (address) =>
        Promise.resolve(address === HERE ? { name: 'Northwind Freight' } : undefined),
      drive: (driving) => {
        given.push(driving);
        return {
          read: () => Promise.resolve({ address: HERE, elements: [] }),
        } as unknown as AgentPage;
      },
      log: {
        record: (entry) => {
          entries.push(entry);
          return Promise.resolve();
        },
      },
    });
    await services.page(SAILOR).read();
    const [driving] = given;
    const office = {
      id: 'f1',
      question: 'Which office would you work from?',
      choices: ['Harbourside', 'Old Town'],
      many: false,
    };

    expect(await driving?.picks?.([office], HERE)).toEqual([{ id: 'f1', choices: ['Old Town'] }]);
    expect(await driving?.jobsLike?.(HERE)).toEqual(['x1']);
    const [picking, naming] = provider.requests.map(({ messages }) => JSON.stringify(messages));
    expect(picking).toContain('The job: Fleet Planner');
    expect(naming).toContain('1. Deck Officer at Harbour Ferries');
    expect(naming).toContain('The job: Fleet Planner at Northwind Freight');
    const application = { address: HERE, title: 'Fleet Planner' };
    expect(entries.map((entry) => entry.application)).toEqual([application, application]);
  });

  it('names the jobs like the role from all their resumes, as code counts from all of them', async () => {
    const { deps } = servicesFor([]);
    const provider = scriptedProvider([{ value: { jobs: [2] } }], { id: 'google' });
    const given: Driving[] = [];
    const crossings = Profile.parse({
      id: 'p2',
      createdAt: 1,
      updatedAt: 1,
      name: 'Crossings',
      experience: [
        { id: 'x2', title: 'Deckhand', company: 'Coastal Crossings', start: '2016', end: '2019' },
      ],
    });
    const services = agentServices({
      ...deps,
      title: 'Fleet Planner',
      connections: {
        ...deps.connections,
        list: () => Promise.resolve([connection('google', true)]),
        connected: () => Promise.resolve([connection('google', true)]),
      },
      build: () => Promise.resolve(provider),
      drive: (driving) => {
        given.push(driving);
        return {
          read: () => Promise.resolve({ address: HERE, elements: [] }),
        } as unknown as AgentPage;
      },
    });
    await services.page({ ...SAILOR, profiles: [SAILOR.profile, crossings] }).read();

    expect(await given[0]?.jobsLike?.(HERE)).toEqual(['x2']);
    const [naming] = provider.requests.map(({ messages }) => JSON.stringify(messages));
    expect(naming).toContain('1. Deck Officer at Harbour Ferries');
    expect(naming).toContain('2. Deckhand at Coastal Crossings');
  });
});

describe('where the job is, for code’s fill', () => {
  it('is asked as the panel asks it, by the driven page', () => {
    const { deps } = servicesFor([]);
    const whereIs = () => Promise.resolve(['NO']);
    const given: Driving[] = [];
    const drive = (driving: Driving) => {
      given.push(driving);
      return {} as AgentPage;
    };

    agentServices({ ...deps, drive, whereIs }).page(NOBODY);
    agentServices({ ...deps, drive }).page(NOBODY);

    expect(given[0]?.whereIs).toBe(whereIs);
    expect(given[1]).not.toHaveProperty('whereIs');
  });

  it('gives the driven page the answers the record holds, so it knows what code chose before', () => {
    const { deps } = servicesFor([]);
    const answeredAt = () => Promise.resolve([]);
    const given: Driving[] = [];
    const drive = (driving: Driving) => {
      given.push(driving);
      return {} as AgentPage;
    };

    agentServices({ ...deps, drive, answeredAt }).page(NOBODY);
    agentServices({ ...deps, drive }).page(NOBODY);

    expect(given[0]?.answeredAt).toBe(answeredAt);
    expect(given[1]).not.toHaveProperty('answeredAt');
  });
});

describe('the agent’s run where an employer asks for no AI (SPEC 2.4)', () => {
  const HERE = 'https://job-boards.greenhouse.io/harbourferries/jobs/4100';
  const RULE = 'Please do not use AI tools to write your answers.';
  const POSTED = 'Applications written with AI tools will not be considered.';

  /** The run's check, for a posting that may ask, a company, and what was chosen where. */
  function held({
    posting,
    company = 'Harbour Ferries',
    chosen = {},
    here,
    unreadable = false,
  }: {
    posting?: string;
    company?: string | null;
    chosen?: Record<string, 'myself' | 'their-ai'>;
    here?: 'myself' | 'their-ai';
    unreadable?: boolean;
  } = {}) {
    const asked: string[] = [];
    const { deps } = servicesFor([connection('strong', true)]);
    const services = agentServices({
      ...deps,
      noAi: {
        companyAt: () =>
          Promise.resolve(company === null ? undefined : { name: company, names: [company] }),
        asked: (address) => {
          asked.push(address);
          return Promise.resolve(posting);
        },
        chosenAt: (name) =>
          unreadable
            ? Promise.reject(new Error('Settings can’t be read.'))
            : Promise.resolve(chosen[name]),
        chosenHere: (address) => (address === HERE ? here : undefined),
      },
    });
    const check = services.heldBy;
    if (check === undefined) throw new Error('The run has no check.');
    return { check, asked };
  }

  it('holds the run, quoting the form and naming the company, until they choose their AI there', async () => {
    const { check } = held();

    expect(await check(HERE, RULE)).toEqual({ said: RULE, company: 'Harbour Ferries' });
  });

  it('reads the posting where the form says nothing, and lets the run go where neither asks', async () => {
    expect(await held({ posting: POSTED }).check(HERE, undefined)).toEqual({
      said: POSTED,
      company: 'Harbour Ferries',
    });
    const { check, asked } = held();
    expect(await check(HERE, undefined)).toBeUndefined();
    expect(asked).toEqual([HERE]);
  });

  it('lets the run go where they chose their AI, at the company or at this application alone', async () => {
    expect(
      await held({ chosen: { 'Harbour Ferries': 'their-ai' } }).check(HERE, RULE),
    ).toBeUndefined();
    expect(await held({ company: null, here: 'their-ai' }).check(HERE, RULE)).toBeUndefined();
  });

  it('holds it where they chose to write their own, saying so, or their choice can’t be read', async () => {
    const mine = held({ chosen: { 'Harbour Ferries': 'myself' } });
    expect(await mine.check(HERE, RULE)).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'myself',
    });
    // At this application alone, ahead of the company's.
    const here = held({ chosen: { 'Harbour Ferries': 'their-ai' }, here: 'myself' });
    expect(await here.check(HERE, RULE)).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
      chose: 'myself',
    });
    // Not read, so not chosen: held, and asked again.
    expect(await held({ unreadable: true }).check(HERE, RULE)).toEqual({
      said: RULE,
      company: 'Harbour Ferries',
    });
  });

  it('names no company where it isn’t known, or its name has no words', async () => {
    expect(await held({ company: null }).check(HERE, RULE)).toEqual({ said: RULE });
    expect(await held({ company: '—' }).check(HERE, RULE)).toEqual({ said: RULE });
  });

  it('never holds the run where the panel gives it nothing to check', () => {
    expect(agentServices(servicesFor([connection('strong', true)]).deps).heldBy).toBeUndefined();
  });
});

describe('the day’s totals the run counts in', () => {
  it('are handed on with the site the application is on, and are none where none are given', () => {
    const { deps } = servicesFor([]);
    const totals = { count: () => Promise.resolve() };

    const counting = agentServices({ ...deps, totals, site: 'Lever' });
    expect(counting.totals).toBe(totals);
    expect(counting.site).toBe('Lever');

    const plain = agentServices(deps);
    expect('totals' in plain || 'site' in plain).toBe(false);
  });
});
