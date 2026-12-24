import { describe, expect, it, vi } from 'vitest';
import { QueueItem } from '../../queue/item';
import { queueActions, SkipUnkept, type ActionsBrowser } from './queue-actions';

/* The person's ways on with a queued application, over stand-ins for the queue and the browser. */

const paused = (tabId: number | undefined) =>
  QueueItem.parse({
    id: 'q1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
    title: 'Fleet Planner',
    state: 'paused',
    why: 'bot-check',
    ...(tabId === undefined ? {} : { tabId, windowId: 7 }),
  });

/**
 * The queue's window 7 with tab 42 open, the queue having opened 41 and 43 in it this session:
 * 41 is still there, the person has moved 43 to their own window 9, and 44 is closed.
 */
function standIns({
  allowed = true,
  marking = 'kept',
  ending = 'kept',
}: { allowed?: boolean; marking?: 'kept' | 'fails'; ending?: 'kept' | 'fails' } = {}) {
  const did: string[] = [];
  const tabs = new Map([
    [41, 7],
    [42, 7],
    [43, 9],
  ]);
  const browser: ActionsBrowser = {
    windowOf: (tabId) => Promise.resolve(tabs.get(tabId)),
    show: ({ windowId, tabId }) =>
      Promise.resolve(did.push(`showed tab ${String(tabId)} in window ${String(windowId)}`)),
    close: (tabId) => Promise.resolve(did.push(`closed tab ${String(tabId)}`)),
  };
  const queue = {
    end: (id: string, why: string, kept: { site?: string } = {}) =>
      ending === 'fails'
        ? Promise.reject(new Error('The database is closed.'))
        : Promise.resolve(
            did.push(`${id} ${why}${kept.site === undefined ? '' : ` at ${kept.site}`}`),
          ),
    carryOn: (id: string) => Promise.resolve(did.push(`${id} carried on`)),
    chooseNoAi: (id: string, choice: string) => Promise.resolve(did.push(`${id} chose ${choice}`)),
    takeOut: (id: string) => Promise.resolve(did.push(`${id} taken out`)),
    putBack: ({ id }: QueueItem) => Promise.resolve(did.push(`${id} put back`)),
  };
  const session = { read: () => Promise.resolve({ windowId: 7, tabIds: [41, 43, 44] }) };
  const resume = (first: Promise<unknown>) => {
    void first.then(() => did.push('turned the queue on'));
  };
  const request = (address: string) => {
    did.push(`asked to allow ${new URL(address).hostname}`);
    return Promise.resolve(allowed);
  };
  const keep = (company: string, choice: string) =>
    Promise.resolve(did.push(`kept ${choice} for ${company}`));
  const sentByThem = (address: string) =>
    marking === 'fails'
      ? Promise.reject(new Error('The database is closed.'))
      : Promise.resolve(did.push(`marked ${address} sent by them`));
  return {
    actions: queueActions(queue as never, session, browser, resume, request, keep, sentByThem),
    did,
  };
}

describe('the ways on with a queued application', () => {
  it('goes to its tab and closes it as it’s skipped, where the queue opened that tab', async () => {
    const { actions, did } = standIns();

    expect(await actions.goTo(paused(41))).toBe(true);
    expect(await actions.closes(paused(41))).toBe(true);
    await actions.skip(paused(41));

    expect(did).toEqual(['showed tab 41 in window 7', 'q1 skipped', 'closed tab 41']);
  });

  it('marks its record sent by the person, then ends it as theirs, and leaves its tab as it is', async () => {
    const { actions, did } = standIns();

    await actions.sent(paused(41));

    expect(did).toEqual([
      'marked https://job-boards.greenhouse.io/northwind/jobs/7 sent by them',
      'q1 you-sent',
    ]);
  });

  it('leaves one the person sent ready to say again where its record can’t be marked', async () => {
    const { actions, did } = standIns({ marking: 'fails' });

    await expect(actions.sent(paused(41))).rejects.toThrow('The database is closed.');

    expect(did).toEqual([]);
  });

  it('carries one on, then turns the queue on, once it waits its turn', async () => {
    const { actions, did } = standIns();

    await actions.carryOn(paused(41));

    await vi.waitFor(() => {
      expect(did).toEqual(['q1 carried on', 'turned the queue on']);
    });
  });

  it('asks the browser for the site it paused at, from the press, and carries it on where allowed', async () => {
    const { actions, did } = standIns();
    const atSite = QueueItem.parse({
      ...paused(41),
      why: 'site-access',
      site: 'https://apply.harbourworks.example/form',
    });

    const allowing = actions.allow(atSite);
    // Asked before anything is awaited, while the press still counts as the person's.
    expect(did).toEqual(['asked to allow apply.harbourworks.example']);

    expect(await allowing).toBe(true);
    await vi.waitFor(() => {
      expect(did).toEqual([
        'asked to allow apply.harbourworks.example',
        'q1 carried on',
        'turned the queue on',
      ]);
    });
  });

  // SPEC 2.7: "If the user says no, fillfree skips that job and logs why in plain words."
  it('skips it where the person doesn’t allow the site, keeping which, and closes its tab as a skip does', async () => {
    const { actions, did } = standIns({ allowed: false });
    const atSite = QueueItem.parse({
      ...paused(41),
      why: 'site-access',
      site: 'https://apply.harbourworks.example/form',
    });

    expect(await actions.allow(atSite)).toBe(false);

    expect(did).toEqual([
      'asked to allow apply.harbourworks.example',
      'q1 not-allowed at https://apply.harbourworks.example/form',
      'closed tab 41',
    ]);
  });

  it('fails as a skip that didn’t take where the person says no and the queue can’t keep it', async () => {
    const { actions, did } = standIns({ allowed: false, ending: 'fails' });
    const atSite = QueueItem.parse({
      ...paused(41),
      why: 'site-access',
      site: 'https://apply.harbourworks.example/form',
    });

    await expect(actions.allow(atSite)).rejects.toBeInstanceOf(SkipUnkept);

    // Still the queue's, paused at the site: its tab stays.
    expect(did).toEqual(['asked to allow apply.harbourworks.example']);
  });

  it('asks for its own page where it names no other site, and keeps that where it’s not allowed', async () => {
    const { actions, did } = standIns({ allowed: false });

    expect(await actions.allow(QueueItem.parse({ ...paused(undefined), why: 'site-access' }))).toBe(
      false,
    );

    expect(did).toEqual([
      'asked to allow job-boards.greenhouse.io',
      'q1 not-allowed at https://job-boards.greenhouse.io/northwind/jobs/7',
    ]);
  });

  it('keeps a choice where an employer asks for no AI for its company first, and goes on only with their AI', async () => {
    const { actions, did } = standIns();
    const asking = (company?: string) =>
      QueueItem.parse({
        ...paused(41),
        why: 'asks-no-ai',
        noAi: { said: 'Please do not use AI.', ...(company === undefined ? {} : { company }) },
      });

    await actions.chooseNoAi(asking('Northwind'), 'their-ai');
    await vi.waitFor(() => {
      expect(did).toEqual([
        'kept their-ai for Northwind',
        'q1 chose their-ai',
        'turned the queue on',
      ]);
    });
    did.length = 0;
    await actions.chooseNoAi(asking('Northwind'), 'myself');
    // Where the company isn't known, for this application alone.
    await actions.chooseNoAi(asking(), 'myself');

    expect(did).toEqual(['kept myself for Northwind', 'q1 chose myself', 'q1 chose myself']);
  });

  it('takes one out and puts it back, touching no tab', async () => {
    const { actions, did } = standIns();

    await actions.takeOut(paused(41));
    await actions.putBack(paused(41));

    expect(did).toEqual(['q1 taken out', 'q1 put back']);
  });

  it('goes to a tab the person moved out of the queue’s window, where it is, but leaves it open as it’s skipped', async () => {
    const { actions, did } = standIns();

    expect(await actions.goTo(paused(43))).toBe(true);
    expect(await actions.closes(paused(43))).toBe(false);
    await actions.skip(paused(43));

    expect(did).toEqual(['showed tab 43 in window 9', 'q1 skipped']);
  });

  it('neither goes to nor closes a tab that’s gone or the queue didn’t open, and still skips it', async () => {
    const { actions, did } = standIns();

    // Tab 42 is in the queue's window, but someone else's: a row's tab ID can be another's.
    expect(await actions.goTo(paused(42))).toBe(false);
    expect(await actions.goTo(paused(44))).toBe(false);
    expect(await actions.goTo(paused(undefined))).toBe(false);
    for (const tabId of [42, 44, undefined])
      expect(await actions.closes(paused(tabId))).toBe(false);
    await actions.skip(paused(42));

    expect(did).toEqual(['q1 skipped']);
  });
});
