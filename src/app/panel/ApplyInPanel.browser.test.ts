import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Mode } from '../../agent/policy';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * The line under "Let fillfree apply" (SPEC 4.9): what a run from this page does at the submit,
 * in the mode the person chose in Settings. Made-up employers' boards and forms.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ON_A_BOARD = 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702';
const ELSEWHERE = 'https://careers.example/northwind-freight/deck-officer';

const STOPS = 'It fills what it knows, answers the rest with your AI, and stops before submitting.';
const SUBMITS =
  'It fills what it knows, answers the rest with your AI, and submits for you. If an answer isn’t from your profile or saved answers, it stops for you to check it first.';

const READY = { state: { is: 'ready' }, title: TITLE } as const;
const agent: AgentPanel = {
  shown: () => READY,
  subscribe: () => () => undefined,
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
};

/** The side panel beside a form at that address, with the agent's mode as Settings has it. */
async function beside(address: string, mode: Mode | 'fails') {
  const form = [field('e1', 'First name'), field('e2', 'Email')];
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address,
  };
  made.world.agentMode = mode;
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  return made;
}

const apply = () => page.getByRole('button', { name: 'Let fillfree apply' });

describe('the line under “Let fillfree apply”', () => {
  it('says it stops before submitting where they chose “Review before submit”', async () => {
    await beside(ON_A_BOARD, 'review-before-submit');
    await expect.element(apply()).toBeVisible();
    await expect.element(page.getByText(STOPS)).toBeVisible();
  });

  it('says it submits for them where they chose “Submit for me” and the page is on a board fillfree knows', async () => {
    await beside(ON_A_BOARD, 'auto-submit');
    await expect.element(page.getByText(SUBMITS)).toBeVisible();
    await expect.element(page.getByText(STOPS)).not.toBeInTheDocument();
  });

  it('says it stops before submitting in “Submit for me” on a site that isn’t a board, as it does there', async () => {
    await beside(ELSEWHERE, 'auto-submit');
    await expect.element(page.getByText(STOPS)).toBeVisible();
  });

  it('says it asks before each step where they chose “Review every step”', async () => {
    await beside(ON_A_BOARD, 'review-every-step');
    await expect
      .element(
        page.getByText(
          'It fills what it knows, asks your OK before each step your AI takes, and stops before submitting.',
        ),
      )
      .toBeVisible();
  });

  it('says what the mode changed in Settings does at the next look, and the default where it can’t be read', async () => {
    const { app, world } = await beside(ON_A_BOARD, 'review-before-submit');
    await expect.element(page.getByText(STOPS)).toBeVisible();
    world.agentMode = 'auto-submit';
    await app.again();
    await settled();
    await expect.element(page.getByText(SUBMITS)).toBeVisible();
    world.agentMode = 'fails';
    await app.again();
    await settled();
    await expect.element(page.getByText(STOPS)).toBeVisible();
  });
});
