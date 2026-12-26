import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled } from './application-world';

/*
 * The job heading in the side panel, beside a form whose page is titled as a board titles it: the
 * job, with the company over it where fillfree knows it, and not in it again.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://jobs.example/practice-studio/harbour-pilot';
const PAGE_TITLE = 'Job Application for Harbour Pilot at Practice Studio';

const READY = { state: { is: 'ready' }, title: '' } as const;

/** The agent, ready to apply, keeping what each run was started with. */
function agentReady() {
  const applied: unknown[][] = [];
  const agent: AgentPanel = {
    shown: () => READY,
    subscribe: () => () => undefined,
    apply: (...args) => {
      applied.push(args);
    },
    again: () => undefined,
    carryOn: () => undefined,
    stop: () => undefined,
    notAllowed: () => undefined,
    back: () => undefined,
    asked: () => undefined,
    show: () => Promise.resolve(false),
    put: () => undefined,
    tookOut: () => undefined,
  };
  return { agent, applied };
}

/** The side panel at its narrowest, 320px, beside the form, its company known or not. */
async function beside(
  company: string | undefined,
  { title = PAGE_TITLE, address = ADDRESS }: { title?: string; address?: string } = {},
) {
  const form = [field('e1', 'First name')];
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title,
    fields: form,
    address,
  };
  if (company !== undefined) made.world.companies[address] = { name: company, names: [company] };
  const { agent, applied } = agentReady();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  return { applied };
}

const heading = () => page.getByRole('heading', { level: 1 });

describe('the job heading in the side panel', () => {
  it('names the job on one line, the company over it, not the board’s title of the page', async () => {
    await beside('Practice Studio');
    await expect.element(heading()).toBeVisible();
    expect(heading().element().textContent).toBe('Harbour Pilot');
    await expect
      .element(page.getByText('On this page\u00a0· Practice Studio', { exact: true }))
      .toBeVisible();
    const words = document.createRange();
    words.selectNodeContents(heading().element());
    expect(words.getClientRects()).toHaveLength(1);
  });

  it('with no company known, names the page without the board’s words before the job', async () => {
    await beside(undefined);
    await expect.element(heading()).toBeVisible();
    expect(heading().element().textContent).toBe('Harbour Pilot at Practice Studio');
    await expect.element(page.getByText('On this page', { exact: true })).toBeVisible();
  });

  it('names the job without what its board writes around it, the company known by another name', async () => {
    await beside('Practice Studio Hamburg', {
      title: 'Harbour Pilot | Jobs bei Practice Studio',
      address: 'https://practice.jobs.personio.de/job/2904417/apply',
    });
    await expect.element(heading()).toBeVisible();
    expect(heading().element().textContent).toBe('Harbour Pilot');
  });

  it('gives the agent the company and the job, for its heading as it applies', async () => {
    const { applied } = await beside('Practice Studio');
    await userEvent.click(page.getByRole('button', { name: 'Fill and answer with my AI' }));
    expect(applied).toEqual([
      [7, PAGE_TITLE, expect.anything(), 'Practice Studio', 'Harbour Pilot'],
    ]);
  });
});
