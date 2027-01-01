import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import './../ui/tokens.css';
import './../ui/base.css';
import type { AgentPanel, AgentShown } from './panel/agent-panel';
import type { Application, Seen } from './panel/application';
import { SidePanel } from './SidePanel';

/* The side panel's body while the agent's run shows, whatever the panel sees beside it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A stand-in for the panel's side of the page, seeing what it's given. */
const beside = (seen: Seen) =>
  ({
    seen: () => seen,
    subscribe: () => () => undefined,
    start: () => () => undefined,
    stop: () => undefined,
    notAllowed: () => undefined,
    readHere: () => Promise.resolve(),
  }) as unknown as Application;

/** A stand-in for the agent's run, showing what it's given until `show` says otherwise. */
function agentShowing(first: AgentShown) {
  let shown = first;
  const listeners = new Set<() => void>();
  const agent = {
    shown: () => shown,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    apply: () => undefined,
    again: () => undefined,
    carryOn: () => undefined,
    stop: () => undefined,
    notAllowed: () => undefined,
    back: () => undefined,
    asked: () => undefined,
    show: () => Promise.resolve(false),
    put: () => undefined,
    tookOut: () => undefined,
  } satisfies AgentPanel;
  const show = (next: AgentShown) => {
    flushSync(() => {
      shown = next;
      for (const listener of listeners) listener();
    });
  };
  return { agent, show };
}

const draw = (application: Application, agent: AgentPanel) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application, agent, onAddResume: () => undefined }));
  });
};

it('says at its top that the browser’s offline, and what still works, only while it is', async () => {
  let online = true;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  try {
    const { agent } = agentShowing({ title: '', state: { is: 'ready' } });
    draw(beside({ is: 'looking' }), agent);
    const line = page.getByText('You’re offline.', { exact: false }).first();
    await expect.element(line).not.toBeInTheDocument();
    online = false;
    dispatchEvent(new Event('offline'));
    await expect.element(line).toBeVisible();
    const body = page.getByRole('main').element();
    expect(body.firstElementChild?.textContent).toMatch(
      /^You’re offline\. fillfree can still fill in a form\. Your AI answers again when you’re back\./u,
    );
  } finally {
    Reflect.deleteProperty(navigator, 'onLine');
  }
});

describe('the side panel while the agent’s run shows', () => {
  it('shows the run alone, though the page it drives has moved on, and the panel’s own way back after', async () => {
    const { agent, show } = agentShowing({
      title: 'Harbour Pilot',
      state: { is: 'working', lines: [] },
    });
    draw(beside({ is: 'elsewhere' }), agent);

    await expect.element(page.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
    expect(document.body.textContent).not.toContain('open a job to');
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();

    show({ title: '', state: { is: 'ready' } });
    // Back to the form: the panel's own empty state again. Its words are read from the page, as
    // the highlighter holds one of them in an element of its own.
    await expect.poll(() => document.body.textContent).toContain('open a job to');
    expect(page.getByRole('heading', { name: 'Harbour Pilot' }).elements()).toHaveLength(0);
  });

  it('keeps what they choose where the run stopped for no AI, then goes on or back (SPEC 2.4)', async () => {
    const address = 'https://job-boards.greenhouse.io/harbourferries/jobs/4100';
    const said = 'Please do not use AI tools to write your answers.';
    const { agent } = agentShowing({
      title: 'Harbour Pilot',
      state: {
        is: 'ended',
        ending: {
          why: 'paused',
          pause: { why: 'asks-no-ai', said, company: 'Harbour Ferries', address },
        },
        lines: [],
      },
    });
    const did: string[] = [];
    const application = {
      ...beside({ is: 'elsewhere' }),
      chooseNoAiFor: (at: string, company: string | undefined, choice: string) => {
        did.push(`${choice} for ${company ?? 'nobody'} at ${at}`);
        return Promise.resolve();
      },
    } as unknown as Application;
    draw(application, {
      ...agent,
      carryOn: () => did.push('carry on'),
      back: () => did.push('back'),
      asked: () => undefined,
      show: () => Promise.resolve(false),
      put: () => undefined,
      tookOut: () => undefined,
    });

    await page.getByRole('button', { name: 'Use my AI anyway' }).click();
    await expect
      .poll(() => did)
      .toEqual([`their-ai for Harbour Ferries at ${address}`, 'carry on']);
    await page.getByRole('button', { name: 'Write my own answers' }).click();
    await expect
      .poll(() => did.slice(2))
      .toEqual([`myself for Harbour Ferries at ${address}`, 'back']);
  });

  // SPEC 2.7: allowed, the run resumes; a no skips the job.
  it('goes on where the browser allows the site the run stopped at, and ends the run where it says no', async () => {
    const url = 'https://careers.northwind.example/apply';
    const { agent } = agentShowing({
      title: 'Harbour Pilot',
      state: {
        is: 'ended',
        ending: {
          why: 'paused',
          pause: { why: 'site-access', host: 'careers.northwind.example', url },
        },
        lines: [],
      },
    });
    const did: string[] = [];
    const answers = [true, false];
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(SidePanel, {
          application: beside({ is: 'elsewhere' }),
          agent: {
            ...agent,
            carryOn: () => did.push('carry on'),
            notAllowed: () => did.push('not allowed'),
          },
          onAddResume: () => undefined,
          onAllowSite: (asked: string) => {
            did.push(`asked for ${asked}`);
            return Promise.resolve(answers.shift() ?? false);
          },
        }),
      );
    });

    await page.getByRole('button', { name: 'Allow it' }).click();
    await expect.poll(() => did).toEqual([`asked for ${url}`, 'carry on']);
    await page.getByRole('button', { name: 'Allow it' }).click();
    await expect.poll(() => did.slice(2)).toEqual([`asked for ${url}`, 'not allowed']);
  });

  it('never offers LinkedIn’s “Read Easy Apply” over the run', async () => {
    const { agent } = agentShowing({
      title: 'Harbour Pilot',
      state: { is: 'ended', ending: { why: 'cancelled' }, lines: [] },
    });
    draw(
      beside({ is: 'ask', tabId: 7, page: 'https://www.linkedin.com/jobs/view/4100000000/' }),
      agent,
    );

    await expect.element(page.getByRole('button', { name: 'Back to the form' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Read Easy Apply' }).elements()).toHaveLength(0);
  });
});
